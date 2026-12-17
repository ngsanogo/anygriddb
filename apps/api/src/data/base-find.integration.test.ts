import { randomBytes } from "node:crypto";
import type { Binding } from "@anygriddb/core";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBindings } from "../auth/access.js";
import { recordingBus } from "../realtime/recording-bus.test-helpers.js";
import { createTestDatabase } from "../test-database.js";
import { createRows, findLiveTable, loadRowScope } from "../services/rows.js";
import { findInBase } from "./base-find.js";
import { insertBase, insertTable } from "./schema-ops.js";

const suffix = randomBytes(6).toString("hex");

describe("find rows in a base", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let owner = "";
  let baseId = "";
  let alpha = "";
  let beta = "";
  const others: string[] = [];

  beforeAll(async () => {
    const created = await createTestDatabase("basefind");
    db = created.db;
    close = created.close;
    const people = await db
      .insertInto("users")
      .values({ email: `find-${suffix}@example.com`, displayName: "Finder" })
      .returning("id")
      .executeTakeFirstOrThrow();
    owner = people.id;
    baseId = (await insertBase(db, owner, { name: "Search" })).id;
    alpha = (
      await insertTable(db, owner, {
        baseId,
        name: "Alpha",
        columns: [
          { name: "name", label: "Name", fieldType: "text" },
          { name: "secret", label: "Secret", fieldType: "text" },
        ],
      })
    ).id;
    beta = (
      await insertTable(db, owner, {
        baseId,
        name: "Beta",
        columns: [{ name: "name", label: "Name", fieldType: "text" }],
      })
    ).id;
    await write(alpha, [
      "batch one",
      "batch two",
      "batch three",
      "batch four",
      "solitary",
      "shared alpha",
    ]);
    await write(beta, ["shared beta", "only beta"]);
    await writeValues(alpha, [{ name: "vault", secret: "classified" }]);
    // Five tables more, one row each: past a first wave of reads.
    for (const name of ["Gamma", "Delta", "Epsilon", "Zeta", "Eta"]) {
      const id = (
        await insertTable(db, owner, {
          baseId,
          name,
          columns: [{ name: "name", label: "Name", fieldType: "text" }],
        })
      ).id;
      others.push(id);
      await write(id, [`common ${name}`]);
    }
  });

  afterAll(async () => {
    await close?.();
  });

  async function write(tableId: string, names: readonly string[]) {
    await writeValues(
      tableId,
      names.map((name) => ({ name })),
    );
  }

  async function writeValues(
    tableId: string,
    rows: ReadonlyArray<Record<string, string>>,
  ) {
    const table = await findLiveTable(db, tableId);
    if (!table) throw new Error("missing table");
    const scope = await loadRowScope(
      db,
      { userId: owner, bindings: await loadBindings(db, owner) },
      table,
    );
    await createRows(
      { db, bus: recordingBus().bus, log: () => undefined },
      scope,
      rows.map((values) => ({ values })),
      { source: "web" },
    );
  }

  async function search(text: string, limit?: number) {
    return findInBase(
      db,
      { userId: owner, bindings: await loadBindings(db, owner) },
      baseId,
      text,
      { limit: limit ?? 20, asks: ["rows.read"] },
    );
  }

  /** A search by someone who holds only `bindings`. */
  async function searchAs(
    bindings: Binding[],
    text: string,
    asks: Parameters<typeof findInBase>[4]["asks"] = ["rows.read"],
  ) {
    return findInBase(db, { userId: owner, bindings }, baseId, text, {
      limit: 20,
      asks,
    });
  }

  it("finds a row by a word in a field, in the base's table order", async () => {
    const found = await search("shared");
    expect(found.more).toBe(false);
    expect(found.searched).toBe(7);
    expect(found.tables).toBe(7);
    expect(found.hits.map((hit) => hit.label)).toEqual([
      "shared alpha",
      "shared beta",
    ]);
    expect(found.hits.map((hit) => hit.tableName)).toEqual(["Alpha", "Beta"]);
    expect(found.hits.map((hit) => hit.tableId)).toEqual([alpha, beta]);
  });

  it("stops after a few rows of one table and says more remain", async () => {
    const found = await search("batch");
    expect(found.hits).toHaveLength(3);
    expect(found.hits.every((hit) => hit.tableId === alpha)).toBe(true);
    expect(found.more).toBe(true);
    const one = await search("solitary");
    expect(one.hits.map((hit) => hit.label)).toEqual(["solitary"]);
    expect(one.more).toBe(false);
  });

  it("returns nothing to someone who may read no table", async () => {
    const found = await searchAs([], "solitary");
    expect(found).toEqual({ hits: [], more: false, searched: 0, tables: 0 });
  });

  it("searches only the tables a role is given on", async () => {
    const found = await searchAs(
      [{ role: "viewer", scope: "table", scopeId: beta }],
      "shared",
    );
    expect(found.hits.map((hit) => hit.label)).toEqual(["shared beta"]);
    expect(found.tables).toBe(1);
  });

  it("searches no table whose role does not give what is asked besides", async () => {
    // A reader takes nothing out of the base: a token, which asks for an
    // export too, finds nothing through it; a session does.
    const reader: Binding[] = [
      { role: "reader", scope: "base", scopeId: baseId },
    ];
    const exported = await searchAs(reader, "solitary", [
      "rows.read",
      "data.export",
    ]);
    expect(exported).toEqual({ hits: [], more: false, searched: 0, tables: 0 });
    const read = await searchAs(reader, "solitary");
    expect(read.hits.map((hit) => hit.label)).toEqual(["solitary"]);
  });

  it("does not search a field a rule hides, nor a row a rule keeps out", async () => {
    expect((await search("classified")).hits.map((hit) => hit.label)).toEqual([
      "vault",
    ]);
    const hiding: Binding[] = [
      {
        role: "viewer",
        scope: "table",
        scopeId: alpha,
        fields: { name: "read", secret: "hide" },
      },
    ];
    expect((await searchAs(hiding, "classified")).hits).toEqual([]);
    // The row is still found by the field it shows.
    expect(
      (await searchAs(hiding, "vault")).hits.map((hit) => hit.label),
    ).toEqual(["vault"]);
    const narrowing: Binding[] = [
      {
        role: "viewer",
        scope: "table",
        scopeId: alpha,
        rows: {
          conjunction: "and",
          conditions: [{ column: "name", op: "contains", value: "batch" }],
        },
      },
    ];
    const narrowed = await searchAs(narrowing, "solitary");
    expect(narrowed.hits).toEqual([]);
    expect(narrowed.searched).toBe(1);
    expect((await searchAs(narrowing, "batch")).hits).toHaveLength(3);
  });

  it("says how many tables it searched when it stops at its count of tables", async () => {
    const found = await search("common", 2);
    expect(found.hits).toEqual([]);
    expect(found.searched).toBe(2);
    expect(found.tables).toBe(7);
  });

  it("starts no table once its time is spent, and says so", async () => {
    let clock = 0;
    const found = await findInBase(
      db,
      { userId: owner, bindings: await loadBindings(db, owner) },
      baseId,
      "common",
      {
        limit: 20,
        asks: ["rows.read"],
        now: () => {
          clock += 5_000;
          return clock;
        },
      },
    );
    // The first wave of four tables is read, by name since they share a
    // place (Alpha, Beta, Delta, Epsilon); the three after it are not.
    expect(found.searched).toBe(4);
    expect(found.tables).toBe(7);
    expect(found.hits.map((hit) => hit.tableName)).toEqual([
      "Delta",
      "Epsilon",
    ]);
  });
});
