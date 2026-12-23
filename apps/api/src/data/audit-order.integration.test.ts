/**
 * The order of a row's history when writes overlap, against a real
 * database: what the row holds now is what its history shows first.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { buildCreateTable, buildInsert } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test-database.js";
import { runRows, withAudit } from "./audit-context.js";
import { HISTORY_PAGE } from "../trail-cursor.js";
import { readAudit } from "./rows.js";

const columns = [{ name: "title", fieldType: "text" as const, config: {} }];

describe("the order of a row's history", () => {
  const table = `t_${randomBytes(8).toString("hex")}`;
  const tableId = randomUUID();
  let database: Database;
  let pool: pg.Pool;
  let ownerPool: pg.Pool;
  let close: (() => Promise<void>) | undefined;
  let userId = "";

  const newRow = async (title: string) => {
    const inserted = await withAudit(database, { userId, tableId }, (tx) =>
      runRows(tx, buildInsert({ table, columns, values: { title } })),
    );
    return String(inserted[0]?.id);
  };
  const begin = async (client: pg.PoolClient) => {
    await client.query("begin");
    await client.query(
      `select set_config('tableurdb.user_id', $1, true),
              set_config('tableurdb.table_id', $2, true)`,
      [userId, tableId],
    );
  };
  const write = (client: pg.PoolClient, rowId: string, title: string) =>
    client.query(`update "${table}" set "title" = $1 where id = $2`, [
      title,
      rowId,
    ]);
  const titles = async (rowId: string) =>
    (await readAudit(database, tableId, rowId)).events.map(
      (event) => (event.newValue as { title?: string } | null)?.title,
    );

  beforeAll(async () => {
    const created = await createTestDatabase("audit_order");
    database = created.db;
    pool = created.pool;
    ownerPool = created.owner.pool;
    close = created.close;
    for (const statement of buildCreateTable({ table, columns })) {
      await pool.query(statement.text, [...statement.values]);
    }
    userId = (
      await database
        .insertInto("users")
        .values({
          email: `order-${randomBytes(4).toString("hex")}@example.org`,
          displayName: "Olive Order",
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  });

  afterAll(async () => {
    await close?.();
  });

  it("shows the last write first, from a transaction begun before the other", async () => {
    const rowId = await newRow("first");
    const early = await pool.connect();
    const late = await pool.connect();
    try {
      await begin(early);
      await begin(late);
      await write(late, rowId, "second");
      await late.query("commit");
      await write(early, rowId, "third");
      await early.query("commit");
    } finally {
      early.release();
      late.release();
    }

    const held = await pool.query<{ title: string }>(
      `select "title" from "${table}" where id = $1`,
      [rowId],
    );
    expect(held.rows[0]?.title).toBe("third");
    expect(await titles(rowId)).toEqual(["third", "second", "first"]);
  });

  it("keeps events older than the order behind the new ones, by their date", async () => {
    const rowId = await newRow("kept");
    // Only the trail's owner can still write an event with no order: the
    // events from before it, as a restore brings them back (ADR 0121).
    await ownerPool.query(
      `insert into audit_events
         (user_id, action, table_id, record_id, new_value, occurred_at, write_order)
       values
         ($1, 'update', $2, $3, '{"title":"older"}', now() - interval '2 days', null),
         ($1, 'update', $2, $3, '{"title":"old"}', now() - interval '1 day', null)`,
      [userId, tableId, rowId],
    );

    expect(await titles(rowId)).toEqual(["kept", "old", "older"]);
  });

  /** Events written by hand, as the trail's owner: `count` of them. */
  const written = async (
    rowId: string,
    count: number,
    options: { at?: string; unordered?: boolean; marker?: boolean } = {},
  ) => {
    await ownerPool.query(
      `insert into audit_events
         (user_id, action, table_id, record_id, old_value, new_value, occurred_at, write_order)
       select $1, 'update', $2, $3, $4::jsonb, '{"title":"by hand"}',
              coalesce($5::timestamptz, now()),
              case when $6 then null else nextval('audit_events_write_order_seq') end
         from generate_series(1, $7::int)`,
      [
        userId,
        tableId,
        rowId,
        options.marker ? '{"__tableurdb_m2m":[],"__tableurdb_fk":[]}' : null,
        options.at ?? null,
        options.unordered === true,
        count,
      ],
    );
  };
  const page = (rowId: string, size: number, cursor?: string) =>
    readAudit(database, tableId, rowId, undefined, undefined, {
      cursor,
      size,
    });
  /** Every page of a row's history, from the latest back to its first. */
  const pages = async (rowId: string, size: number) => {
    const read: string[][] = [];
    let cursor: string | undefined;
    do {
      const answer = await page(rowId, size, cursor);
      read.push(answer.events.map((event) => event.id));
      cursor = answer.next ?? undefined;
    } while (cursor && read.length < 100);
    return read;
  };

  it("reads a history page by page as it reads it whole", async () => {
    const rowId = await newRow("paged");
    // Of one transaction, so of one instant, each with its own order.
    await written(rowId, 4);
    await written(rowId, 1, { marker: true });
    await written(rowId, 2);
    // In its order, and dated before every event that has none (a clock
    // set back): it is not given again once the pages reach those.
    await written(rowId, 1, { at: "2025-06-01T10:00:00Z" });
    // From before the order was kept: four of one instant, two a
    // microsecond apart, three a day apart, and a marker among them.
    await written(rowId, 4, {
      unordered: true,
      at: "2026-03-01T10:00:00.250000Z",
    });
    await written(rowId, 1, {
      unordered: true,
      marker: true,
      at: "2026-03-01T10:00:00.250000Z",
    });
    for (const at of [
      "2026-02-01T10:00:00.000002Z",
      "2026-02-01T10:00:00.000001Z",
      "2026-01-03T10:00:00Z",
      "2026-01-02T10:00:00Z",
      "2026-01-01T10:00:00Z",
    ]) {
      await written(rowId, 1, { unordered: true, at });
    }

    const whole = await page(rowId, 1000);
    expect(whole.next).toBeNull();
    // The row's own event, and every one written here but the markers.
    expect(whole.events).toHaveLength(1 + 4 + 2 + 1 + 4 + 5);
    const ids = whole.events.map((event) => event.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const size of [1, 3, 7]) {
      const read = await pages(rowId, size);
      expect(read.flat(), `${size} a page`).toEqual(ids);
      // Every page full but the last: nothing left out took a place.
      expect(
        read.slice(0, -1).every((events) => events.length === size),
        `${size} a page`,
      ).toBe(true);
    }
  });

  it("says where a page ends only when an earlier event exists", async () => {
    const full = await newRow("full");
    await written(full, HISTORY_PAGE - 1);
    // The newest of all: it takes no place among those shown.
    await written(full, 1, { marker: true });
    const only = await readAudit(database, tableId, full);
    expect(only.events).toHaveLength(HISTORY_PAGE);
    expect(only.next).toBeNull();

    const more = await newRow("more");
    await written(more, HISTORY_PAGE);
    const latest = await readAudit(database, tableId, more);
    expect(latest.events).toHaveLength(HISTORY_PAGE);
    expect(latest.next).toMatch(/^w\d+$/);
    const earlier = await readAudit(
      database,
      tableId,
      more,
      undefined,
      undefined,
      { cursor: latest.next ?? undefined },
    );
    // The row's own event, its first.
    expect(earlier.events.map((event) => event.action)).toEqual(["insert"]);
    expect(earlier.next).toBeNull();
  });

  it("gives a place taken from another row nothing of that row", async () => {
    const mine = await newRow("mine");
    const other = await newRow("other");
    await written(other, 3);
    await written(mine, 2);
    const place = (await page(mine, 1)).next ?? undefined;
    expect(place).toBeDefined();
    const read = await page(other, 1000, place);
    const whole = await page(other, 1000);
    expect(read.events.map((event) => event.id)).toEqual(
      whole.events.map((event) => event.id),
    );
    // And a place past a row's first event gives nothing.
    expect((await page(mine, 1000, "w1")).events).toEqual([]);
  });
});
