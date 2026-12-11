/**
 * What the home page says of the tables a person opened: the rows they
 * see and the last change, for the tables they can read and no other.
 * It reads the catalog of the tables it is asked about, not the whole of
 * what its caller holds.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { withAudit } from "../data/audit-context.js";
import { recordExport } from "../data/export-audit.js";
import { narrowOn } from "../data/rules.test-helpers.js";
import { keyRing } from "../auth/key-ring.js";
import type { Env } from "../env.js";
import { createTestDatabase } from "../test-database.js";
import {
  browserFactory,
  enrollTotp,
  signUpProved,
} from "./caller.test-helpers.js";

const suffix = randomBytes(6).toString("hex");
const PASSWORD = "correct horse battery staple";

/** Every value a call binds to the statements it sends. */
async function boundBy(call: () => Promise<unknown>): Promise<unknown[]> {
  const sent = vi.spyOn(pg.Client.prototype, "query");
  try {
    await call();
    return sent.mock.calls.flatMap(([first, second]) => [
      ...(Array.isArray(second) ? (second as unknown[]) : []),
      ...(typeof first === "object" && "values" in first
        ? ((first as { values?: unknown[] }).values ?? [])
        : []),
    ]);
  } finally {
    sent.mockRestore();
  }
}

describe("catalog.activity", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  const env = {
    AUTH_ENCRYPTION_KEY: keyRing(randomBytes(32)),
    PUBLIC_URL: "https://grid.example.org",
  } as unknown as Env;
  const hub = {
    closeUser: () => 0,
    closeAllBut: () => 0,
    closeSession: () => 0,
  };
  const browser = browserFactory({ db: () => db, env, hub });
  const owner = browser();
  const stranger = browser();
  const clerk = browser();
  let ownerId = "";
  let clerkId = "";
  let baseId = "";
  let tableId = "";
  let otherId = "";

  beforeAll(async () => {
    const created = await createTestDatabase("catalog-activity");
    db = created.db;
    close = created.close;
    await owner.signUpFirst({
      email: `owner-${suffix}@example.org`,
      displayName: "Olive Owner",
      password: PASSWORD,
    });
    await enrollTotp(owner);
    ownerId = (await owner.call().session.current())?.id ?? "";
    baseId = (await owner.call().catalog.createBase({ name: "Lab" })).id;
    tableId = (
      await owner.call().catalog.createTable({
        baseId,
        name: "Samples",
        columns: [{ name: "ref", label: "Ref", fieldType: "text" }],
      })
    ).id;
    await owner.call().rows.insertMany({
      tableId,
      rows: [{ ref: "A-1" }, { ref: "A-2" }],
    });
    otherId = (
      await owner.call().catalog.createTable({
        baseId,
        name: "Reagents",
        columns: [{ name: "ref", label: "Ref", fieldType: "text" }],
      })
    ).id;
    await signUpProved(stranger, db, {
      email: `stranger-${suffix}@example.org`,
      displayName: "Sam Stranger",
      password: PASSWORD,
    });
    // A role on the samples, and on nothing else of their base.
    clerkId = await signUpProved(clerk, db, {
      email: `clerk-${suffix}@example.org`,
      displayName: "Cleo Clerk",
      password: PASSWORD,
    });
    await withAudit(db, { userId: ownerId, source: "web" }, (tx) =>
      tx
        .insertInto("attributions")
        .values({
          userId: clerkId,
          role: "viewer",
          scope: "table",
          scopeId: tableId,
        })
        .execute(),
    );
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("tells the rows of a table its reader sees, and who changed it last", async () => {
    const [activity] = await owner.call().catalog.activity({
      tableIds: [tableId],
    });
    expect(activity?.tableId).toBe(tableId);
    // A new table starts with rows of its own: the count is theirs too.
    expect(activity?.rows?.estimated).toBe(false);
    expect(activity?.rows?.total).toBeGreaterThanOrEqual(2);
    expect(activity?.changed?.by.name).toBe("Olive Owner");
    expect(Date.now() - Date.parse(activity?.changed?.at ?? "")).toBeLessThan(
      60_000,
    );
  });

  it("does not take an export for a change", async () => {
    const before = await owner.call().catalog.activity({ tableIds: [tableId] });
    // Someone else takes the table's rows out, later.
    const other = await db
      .insertInto("users")
      .values({ email: `export-${suffix}@example.org`, displayName: "Eve" })
      .returning("id")
      .executeTakeFirstOrThrow();
    await recordExport(db, {
      userId: other.id,
      tableId,
      source: "web",
      export: { kind: "view", format: "csv", rows: 2 },
    });
    const after = await owner.call().catalog.activity({ tableIds: [tableId] });
    expect(after[0]?.changed).toEqual(before[0]?.changed);
    expect(after[0]?.changed?.by.name).toBe("Olive Owner");
  });

  it("tells a reader of one table of that table, and of no other of its base", async () => {
    const told = await clerk.call().catalog.activity({
      tableIds: [tableId, otherId],
    });
    expect(told.map((entry) => entry.tableId)).toEqual([tableId]);
    expect(told[0]?.rows?.total).toBeGreaterThanOrEqual(2);
    expect(told[0]?.changed?.by.name).toBe("Olive Owner");
    // Its twin: who holds the base is told of both.
    expect(
      (await owner.call().catalog.activity({ tableIds: [tableId, otherId] }))
        .map((entry) => entry.tableId)
        .sort(),
    ).toEqual([tableId, otherId].sort());
  });

  it("reads the catalog of the tables asked about, and of no other", async () => {
    const bound = await boundBy(async () => {
      const told = await owner.call().catalog.activity({ tableIds: [tableId] });
      expect(told.map((entry) => entry.tableId)).toEqual([tableId]);
    });
    // The table asked about is named to the database; the base's other
    // table, which the owner reads as well, never is.
    expect(bound).toContain(tableId);
    expect(bound).not.toContain(otherId);
  });

  it("counts the rows a rule leaves its reader, and tells them of no change", async () => {
    await narrowOn(db, ownerId, {
      tableId,
      userId: clerkId,
      rowFilter: {
        conjunction: "and",
        conditions: [{ column: "ref", op: "is", value: "A-1" }],
      },
      columns: [],
    });
    try {
      // One row of the samples is hers; a last change could be of another.
      expect(
        await clerk.call().catalog.activity({ tableIds: [tableId] }),
      ).toEqual([
        { tableId, rows: { total: 1, estimated: false }, changed: null },
      ]);
    } finally {
      await narrowOn(db, ownerId, {
        tableId,
        userId: clerkId,
        rowFilter: null,
        columns: [],
      });
    }
    expect(
      (await clerk.call().catalog.activity({ tableIds: [tableId] }))[0]?.changed
        ?.by.name,
    ).toBe("Olive Owner");
  });

  it("says nothing of a table in the trash", async () => {
    const gone = (
      await owner.call().catalog.createTable({
        baseId,
        name: "Discarded",
        columns: [{ name: "ref", label: "Ref", fieldType: "text" }],
      })
    ).id;
    const asked = () =>
      owner.call().catalog.activity({ tableIds: [gone, tableId] });
    expect((await asked()).map((entry) => entry.tableId).sort()).toEqual(
      [gone, tableId].sort(),
    );
    await owner.call().catalog.deleteTable({ tableId: gone });
    expect((await asked()).map((entry) => entry.tableId)).toEqual([tableId]);
  });

  // The base's tables keep their own mark: only the base says it is gone.
  it("says nothing of a table whose base is in the trash, until it is put back", async () => {
    const shelved = (await owner.call().catalog.createBase({ name: "Shelved" }))
      .id;
    const held = (
      await owner.call().catalog.createTable({
        baseId: shelved,
        name: "Boxes",
        columns: [{ name: "ref", label: "Ref", fieldType: "text" }],
      })
    ).id;
    const asked = () =>
      owner.call().catalog.activity({ tableIds: [held, tableId] });
    await owner.call().catalog.deleteBase({ baseId: shelved });
    expect((await asked()).map((entry) => entry.tableId)).toEqual([tableId]);
    await owner.call().catalog.restore({ kind: "base", id: shelved });
    expect((await asked()).map((entry) => entry.tableId).sort()).toEqual(
      [held, tableId].sort(),
    );
  });

  it("says nothing of a client's table, whose rows live in its database", async () => {
    const physicalName = `x_${randomBytes(12).toString("hex")}`;
    const clientId = await withAudit(
      db,
      { userId: ownerId, source: "web" },
      async (tx) => {
        const { rows: sources } = await sql<{ id: string }>`
          insert into sources
            (name, engine, host, port, database, username,
             password_ciphertext, password_nonce)
          values
            (${`Shop ${physicalName}`}, 'postgres', 'db.example.org', 5432,
             'shop', 'reader', '\\x00', '\\x00')
          returning id
        `.execute(tx);
        const { rows: tables } = await sql<{ id: string }>`
          insert into data_tables
            (base_id, name, physical_name, storage, source_id,
             external_schema, external_name, external_key)
          values
            (${baseId}, 'Orders', ${physicalName}, 'external',
             ${sources[0]?.id}, 'public', 'orders', '["id"]'::jsonb)
          returning id
        `.execute(tx);
        return tables[0]?.id ?? "";
      },
    );
    // The owner holds it, as the catalog says.
    expect(
      (await owner.call().catalog.list())
        .flatMap((base) => base.tables)
        .map((table) => table.id),
    ).toContain(clientId);
    expect(
      (
        await owner.call().catalog.activity({ tableIds: [clientId, tableId] })
      ).map((entry) => entry.tableId),
    ).toEqual([tableId]);
  });

  it("says nothing of a table the caller cannot read, or that does not exist", async () => {
    expect(
      await stranger.call().catalog.activity({ tableIds: [tableId] }),
    ).toEqual([]);
    expect(
      await owner.call().catalog.activity({
        tableIds: ["00000000-0000-4000-8000-000000000001"],
      }),
    ).toEqual([]);
  });
});
