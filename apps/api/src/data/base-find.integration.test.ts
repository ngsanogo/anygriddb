import { randomBytes } from "node:crypto";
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
        columns: [{ name: "name", label: "Name", fieldType: "text" }],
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
  });

  afterAll(async () => {
    await close?.();
  });

  async function write(tableId: string, names: readonly string[]) {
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
      names.map((name) => ({ values: { name } })),
      { source: "web" },
    );
  }

  async function search(text: string, limit?: number) {
    return findInBase(
      db,
      { userId: owner, bindings: await loadBindings(db, owner) },
      baseId,
      text,
      limit ?? 20,
    );
  }

  it("finds a row by a word in a field, in the base's table order", async () => {
    const found = await search("shared");
    expect(found.more).toBe(false);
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
    const found = await findInBase(
      db,
      { userId: owner, bindings: [] },
      baseId,
      "solitary",
      20,
    );
    expect(found).toEqual({ hits: [], more: false });
  });
});
