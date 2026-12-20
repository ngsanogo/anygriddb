/**
 * Tables of a client's database exposed with the links between them: each
 * list of the rows that point to a table has a name of its own, and a
 * client's column keeps its name whatever the table next to it is called.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertComputed } from "../data/computed.js";
import { loadEngine } from "../data/engine.js";
import { insertBase } from "../data/schema-ops.js";
import { readPage } from "../data/rows.js";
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
        "create table orgs (id int primary key, name text, city text)",
        `create table teams (
           id int primary key, name text, org_id int references orgs)`,
        "create table cases (id int primary key, team_id int references teams)",
        "insert into orgs values (1, 'North', 'Lille')",
        "insert into teams values (1, 'Red', 1)",
        "insert into cases values (1, 1)",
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

  it("puts right a table two links away, that a lookup of a lookup reads", async () => {
    const { db, actor, deps, client } = source;
    const baseId = (await insertBase(db, actor, { name: "Chain" })).id;
    const { tableIds } = await exposeTables(deps, actor, {
      sourceId: source.sourceId,
      baseId,
      tables: ["orgs", "teams", "cases"].map((name) => ({
        schema: "public",
        name,
      })),
    });
    const [orgsId = "", teamsId = "", casesId = ""] = tableIds;
    const engineOf = async (tableId: string) =>
      (await loadEngine(db, tableId, () => true)).engine;
    const nameOf = async (tableId: string, label: string) =>
      (await engineOf(tableId)).table.columns.find(
        (column) => column.label === label,
      )?.name ?? "";
    const look = async (tableId: string, link: string, target: string) =>
      insertComputed(
        db,
        actor,
        {
          tableId,
          label: "City",
          relation: await nameOf(tableId, link),
          target,
        },
        () => true,
      );
    const read = async (tableId: string) =>
      (
        await readPage(
          db,
          await engineOf(tableId),
          { limit: 1, timeZone: "UTC" },
          { total: false },
        )
      ).rows[0];
    const ofTeam = await look(teamsId, "org_id", await nameOf(orgsId, "city"));
    const ofCase = await look(casesId, "team_id", ofTeam.name);
    expect((await read(casesId))?.[ofCase.name]).toEqual(["Lille"]);
    await client.query("alter table orgs drop column city");
    await expect(read(casesId)).rejects.toMatchObject({
      code: "source_schema_changed",
    });
    expect(await refreshExposedTable(deps, actor, casesId)).toMatchObject({
      added: [],
      removed: ["city"],
    });
    expect((await read(casesId))?.[ofCase.name]).toEqual([]);
    // From the other end too: the teams' list of cases is a link as well.
    await client.query("alter table cases add column spare int");
    await refreshExposedTable(deps, actor, casesId);
    await client.query("alter table cases drop column spare");
    expect(await refreshExposedTable(deps, actor, teamsId)).toMatchObject({
      removed: ["spare"],
    });
  });
});
