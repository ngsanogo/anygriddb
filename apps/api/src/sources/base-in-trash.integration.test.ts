/**
 * A client's table whose base is in the trash: nothing asks the client's
 * database about it. A change seen there would be told to the table's
 * webhooks and automations, and a copy would go on being made of a base
 * nobody can open. Both start again once the base is put back, and the
 * changes made meanwhile are told then.
 */
import type { Database } from "@anygriddb/db";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { restoreBase, trashBase } from "../data/trash.js";
import { recordingBus } from "../realtime/recording-bus.test-helpers.js";
import {
  clientSource,
  type ClientSource,
} from "./client-source.test-helpers.js";
import { exposeTables } from "./expose.js";
import { ensureSyncs, runSync, setTableSync } from "./sync.js";
import { ensureWatches, runWatch, setTableWatch } from "./watch.js";

describe("a client's table whose base is in the trash", () => {
  let source: ClientSource | undefined;
  let db: Database;
  let actor = "";
  let baseId = "";
  let watchedId = "";
  let copiedId = "";
  const { bus, published } = recordingBus();
  const services = () => ({ db, bus, log: () => undefined });

  /** The jobs queued under a key, and those that tell a row's change. */
  const queued = async (jobKey: string) => {
    const { rows } = await sql<{ count: string }>`
      select count(*) as "count" from graphile_worker.jobs
       where key = ${jobKey}
    `.execute(db);
    return Number(rows[0]?.count);
  };
  const told = async () => {
    const { rows } = await sql<{ count: string }>`
      select count(*) as "count" from graphile_worker.jobs
       where task_identifier = 'row_events'
    `.execute(db);
    return Number(rows[0]?.count);
  };
  const forget = (jobKey: string) =>
    sql`delete from graphile_worker._private_jobs where key = ${jobKey}`.execute(
      db,
    );

  beforeAll(async () => {
    source = await clientSource({
      name: "shelved",
      tables: (role) => [
        `create table visits (
           id int primary key,
           label text,
           changed timestamptz not null default now()
         )`,
        `create table stock (id int primary key, label text)`,
        `insert into visits (id, label) values (1, 'a'), (2, 'b')`,
        `insert into stock (id, label) values (1, 'a')`,
        `grant select on all tables in schema public to ${role}`,
      ],
      table: "visits",
    });
    ({ db, actor, baseId, tableId: watchedId } = source);
    ({
      tableIds: [copiedId = ""],
    } = await exposeTables(source.deps, actor, {
      sourceId: source.sourceId,
      baseId,
      tables: [{ schema: "public", name: "stock" }],
    }));
    await setTableWatch(source.deps, actor, {
      tableId: watchedId,
      method: "column",
      column: "changed",
      intervalSeconds: 5,
    });
    await setTableSync(db, actor, { tableId: copiedId, intervalMinutes: 15 });
  }, 180_000);

  afterAll(async () => {
    await source?.close();
  });

  it("is not watched: a change made meanwhile is told once the base is back", async () => {
    // The first check takes its bearings: nothing there is a change.
    expect(await runWatch(services(), watchedId)).toBe(5);
    expect(await told()).toBe(0);
    await trashBase(db, actor, baseId);
    try {
      await source?.client.query(
        `update visits set label = 'x', changed = now() + interval '1 second' where id = 1`,
      );
      published.length = 0;
      expect(await runWatch(services(), watchedId)).toBeNull();
      expect(await told()).toBe(0);
      expect(published).toEqual([]);
      // What queues every watched table again, each minute, leaves it out.
      await forget(`external_watch:${watchedId}`);
      await ensureWatches(db);
      expect(await queued(`external_watch:${watchedId}`)).toBe(0);
    } finally {
      await restoreBase(db, actor, baseId);
    }
    await ensureWatches(db);
    expect(await queued(`external_watch:${watchedId}`)).toBe(1);
    expect(await runWatch(services(), watchedId)).toBe(5);
    expect(await told()).toBe(1);
  });

  it("is not copied, and is again once the base is back", async () => {
    expect(await runSync(services(), copiedId)).toBe(900);
    await trashBase(db, actor, baseId);
    try {
      expect(await runSync(services(), copiedId)).toBeNull();
      await forget(`external_sync:${copiedId}`);
      await ensureSyncs(db);
      expect(await queued(`external_sync:${copiedId}`)).toBe(0);
    } finally {
      await restoreBase(db, actor, baseId);
    }
    await ensureSyncs(db);
    expect(await queued(`external_sync:${copiedId}`)).toBe(1);
    expect(await runSync(services(), copiedId)).toBe(900);
  });
});
