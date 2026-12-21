/**
 * A field kept beside a client's rows (ADR 0046) under a member's field
 * rule: what the rule keeps from them, a filter does not find and a page
 * does not give, as on a field of the client's own.
 */
import type { EngineCatalog, FilterGroup } from "@anygriddb/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBindings } from "../auth/access.js";
import { readerEngine } from "../data/acl.js";
import { aggregateRows, readPage } from "../data/rows.js";
import { narrowOn } from "../data/rules.test-helpers.js";
import { giveOnTableOnly } from "../data/sharing.test-helpers.js";
import { updateRows } from "../services/rows.js";
import {
  type ClientSource,
  clientSource,
} from "./client-source.test-helpers.js";

describe("a field kept beside a client's rows, under a field rule", () => {
  let source: ClientSource;
  let id = "";
  let region = "";
  let note = "";
  let member = "";

  beforeAll(async () => {
    source = await clientSource({
      name: "kept_rules",
      table: "orders",
      tables: (role) => [
        "create table orders (id int primary key, region text)",
        "insert into orders values (1, 'EU'), (2, 'US'), (3, 'EU')",
        `grant select, insert, update, delete on orders to ${role}`,
      ],
      writes: { update: true, insert: true, delete: true },
      kept: ["Note"],
    });
    id = source.field("id");
    region = source.field("region");
    note = source.kept[0] ?? "";
    // Row 3 keeps nothing: its note reads empty to everyone.
    await updateRows(
      source.services(),
      source.scope,
      [
        { rowId: "1", values: { [note]: "Paid in March" } },
        { rowId: "2", values: { [note]: "Paid in May" } },
      ],
      { source: "web" },
    );
    member = (
      await source.db
        .insertInto("users")
        .values({ email: "kept-rules@example.org", displayName: "Member" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    await giveOnTableOnly(
      source.db,
      source.actor,
      source.tableId,
      member,
      "viewer",
    );
  });

  afterAll(async () => {
    await source.close();
  });

  const rule = async (columns: Parameters<typeof narrowOn>[2]["columns"]) => {
    await narrowOn(source.db, source.actor, {
      tableId: source.tableId,
      userId: member,
      rowFilter: null,
      columns,
    });
    return (
      await readerEngine(source.db, source.tableId, {
        userId: member,
        bindings: await loadBindings(source.db, member),
      })
    ).engine;
  };

  const where = (op: string, value?: string): FilterGroup => ({
    conjunction: "and",
    conditions: [
      { column: note, op, ...(value === undefined ? {} : { value }) },
    ] as FilterGroup["conditions"],
  });

  const chosen = async (engine: EngineCatalog, filter: FilterGroup) =>
    (
      await readPage(
        source.db,
        engine,
        { filter, limit: 100, timeZone: "UTC" },
        { total: false },
      )
    ).rows
      .map((row) => String(row[id]))
      .sort();

  const counted = async (engine: EngineCatalog, filter: FilterGroup) =>
    Number(
      (
        await aggregateRows(source.db, engine, { filter, timeZone: "UTC" }, [
          { column: id, fn: "count_all" },
        ])
      )[0],
    );

  const owner = () => source.scope.engine;

  it("finds the rows by their note for whoever sees it", async () => {
    expect(await chosen(owner(), where("contains", "March"))).toEqual(["1"]);
    expect(await chosen(owner(), where("is_empty"))).toEqual(["3"]);
  });

  it("reads a note hidden from a member as empty on every row", async () => {
    const engine = await rule([
      { column: id, access: "read" },
      { column: region, access: "read" },
    ]);
    expect(await chosen(engine, where("contains", "March"))).toEqual([]);
    expect(await chosen(engine, where("starts_with", "Paid"))).toEqual([]);
    expect(await counted(engine, where("contains", "May"))).toBe(0);
    expect(await chosen(engine, where("is_empty"))).toEqual(["1", "2", "3"]);
    expect(await chosen(engine, where("is_not_empty"))).toEqual([]);
  });

  it("reads a note shown on some rows as empty on the others", async () => {
    const engine = await rule([
      { column: id, access: "read" },
      { column: region, access: "read" },
      {
        column: note,
        access: "read",
        rows: {
          conjunction: "and",
          conditions: [{ column: region, op: "is", value: "EU" }],
        },
      },
    ]);
    const page = await readPage(
      source.db,
      engine,
      { limit: 100, timeZone: "UTC" },
      { total: false },
    );
    const notes = Object.fromEntries(
      page.rows.map((row) => [String(row[id]), row[note] ?? null]),
    );
    expect(notes).toEqual({ "1": "Paid in March", "2": null, "3": null });
    expect(await chosen(engine, where("contains", "Paid"))).toEqual(["1"]);
    expect(await chosen(engine, where("contains", "May"))).toEqual([]);
    expect(await counted(engine, where("contains", "May"))).toBe(0);
    expect(await chosen(engine, where("is_empty"))).toEqual(["2", "3"]);
    expect(await chosen(engine, where("not_contains", "March"))).toEqual([
      "2",
      "3",
    ]);
  });
});
