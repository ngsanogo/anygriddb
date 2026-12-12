/**
 * Tables of a client's database exposed with the links between them: each
 * list of the rows that point to a table has a name of its own, and a
 * client's column keeps its name whatever the table next to it is called.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertBase } from "../data/schema-ops.js";
import {
  clientSource,
  type ClientSource,
} from "./client-source.test-helpers.js";
import { exposeTables, refreshExposedTable } from "./expose.js";

describe("a client's tables and their links", () => {
  let source: ClientSource;

  beforeAll(async () => {
    source = await clientSource({
      name: "linked",
      table: "towns",
      tables: (role) => [
        "create table towns (id int primary key, name text)",
        "create table addresses (id int primary key, city text)",
        "create table customers (id int primary key, name text, orders int)",
        `create table orders (
           id int primary key,
           customer_id int references customers,
           billing_id int references addresses,
           shipping_id int references addresses)`,
        `grant select on all tables in schema public to ${role}`,
      ],
    });
  }, 120_000);

  afterAll(async () => {
    await source.close();
  });

  const fieldsOf = async (baseId: string, table: string) =>
    source.db
      .selectFrom("dataColumns as c")
      .innerJoin("dataTables as t", "t.id", "c.tableId")
      .select(["c.name", "c.label", "c.fieldType"])
      .where("t.baseId", "=", baseId)
      .where("t.externalName", "=", table)
      .where("c.deletedAt", "is", null)
      .orderBy("c.position")
      .execute();

  it.each([
    ["the linking table first", ["orders", "customers", "addresses"]],
    ["the linking table last", ["customers", "addresses", "orders"]],
  ])("names each list of linking rows, %s", async (title, names) => {
    const baseId = (await insertBase(source.db, source.actor, { name: title }))
      .id;
    await exposeTables(source.deps, source.actor, {
      sourceId: source.sourceId,
      baseId,
      tables: names.map((name) => ({ schema: "public", name })),
    });
    // Two keys of one table: the second list says which it follows.
    expect(await fieldsOf(baseId, "addresses")).toEqual([
      { name: "f_id", label: "id", fieldType: "number" },
      { name: "city", label: "city", fieldType: "long_text" },
      { name: "orders", label: "orders", fieldType: "relation_one_to_many" },
      {
        name: "orders_shipping_id",
        label: "orders (shipping_id)",
        fieldType: "relation_one_to_many",
      },
    ]);
    // The client's own column keeps its name; the list takes another.
    expect(await fieldsOf(baseId, "customers")).toEqual([
      { name: "f_id", label: "id", fieldType: "number" },
      { name: "name", label: "name", fieldType: "long_text" },
      { name: "orders", label: "orders", fieldType: "number" },
      {
        name: "orders_customer_id",
        label: "orders (customer_id)",
        fieldType: "relation_one_to_many",
      },
    ]);
  });

  it("names a column the client adds later apart from a list already there", async () => {
    const baseId = (
      await insertBase(source.db, source.actor, { name: "Later" })
    ).id;
    const { tableIds } = await exposeTables(source.deps, source.actor, {
      sourceId: source.sourceId,
      baseId,
      tables: ["addresses", "orders"].map((name) => ({
        schema: "public",
        name,
      })),
    });
    await source.client.query("alter table addresses add column orders int");
    try {
      await refreshExposedTable(source.deps, source.actor, tableIds[0] ?? "");
      const labels = (await fieldsOf(baseId, "addresses")).map(
        (field) => field.label,
      );
      expect(labels).toEqual([
        "id",
        "city",
        "orders 2",
        "orders",
        "orders (shipping_id)",
      ]);
    } finally {
      await source.client.query("alter table addresses drop column orders");
    }
  });
});
