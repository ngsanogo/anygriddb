/**
 * Tables of a client's database exposed with the links between them: each
 * list of the rows that point to a table has a name of its own, and a
 * client's column keeps its name whatever the table next to it is called.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { withAudit, type AuditTx } from "../data/audit-context.js";
import { insertComputed } from "../data/computed.js";
import { loadEngine } from "../data/engine.js";
import { addColumn, insertBase } from "../data/schema-ops.js";
import { createShare, revokeShare } from "../data/sharing.js";
import { trashColumn } from "../data/trash.js";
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
        "insert into customers values (1, 'Ada', 0)",
        "insert into orders values (1, 1, null, null)",
        `create table scores (
           customer_id int primary key references customers, points int)`,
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

  /** Exposes tables of the source by name, and gives each one's id. */
  const expose = async (baseId: string, names: readonly string[]) =>
    (
      await exposeTables(source.deps, source.actor, {
        sourceId: source.sourceId,
        baseId,
        tables: names.map((name) => ({ schema: "public", name })),
      })
    ).tableIds;
  /** Gives the table's one view its settings. */
  const arrange = (tableId: string, config: Record<string, unknown>) =>
    withAudit(source.db, { userId: source.actor, tableId }, (tx) =>
      tx
        .updateTable("views")
        .set({ config })
        .where("tableId", "=", tableId)
        .execute(),
    );
  const typeOf = async (baseId: string, table: string, label: string) =>
    (await fieldsOf(baseId, table)).find((field) => field.label === label)
      ?.fieldType;

  it("links a key to a table exposed after the one that holds it", async () => {
    const { db, actor } = source;
    const baseId = (await insertBase(db, actor, { name: "One by one" })).id;
    const [ordersId = ""] = await expose(baseId, ["orders"]);
    expect(await typeOf(baseId, "orders", "customer_id")).toBe("number");
    // A place and a width read nothing of the field.
    await arrange(ordersId, {
      fieldOrder: ["customer_id", "f_id"],
      columnWidths: { customer_id: 90 },
    });
    await expose(baseId, ["customers"]);
    expect(await typeOf(baseId, "orders", "customer_id")).toBe(
      "relation_one_to_many",
    );
    // The addresses its other keys name are not in the base.
    expect(await typeOf(baseId, "orders", "billing_id")).toBe("number");
    expect(await fieldsOf(baseId, "customers")).toContainEqual({
      name: "orders_customer_id",
      label: "orders (customer_id)",
      fieldType: "relation_one_to_many",
    });
    const { engine } = await loadEngine(db, ordersId, () => true);
    const page = await readPage(db, engine, { limit: 10 }, { total: false });
    expect(page.rows.map((row) => row.customer_id)).toEqual([
      [{ id: "1", label: "Ada" }],
    ]);
  });

  it("leaves a key that something reads, and links it once nothing does", async () => {
    const { db, actor, deps } = source;
    const baseId = (await insertBase(db, actor, { name: "Read" })).id;
    const [ordersId = ""] = await expose(baseId, ["orders"]);
    await arrange(ordersId, {
      filter: {
        conjunction: "and",
        conditions: [{ column: "customer_id", op: "is", value: "1" }],
      },
    });
    const twice = await addColumn(db, actor, ordersId, {
      label: "Twice",
      fieldType: "formula",
      formulaSource: "{billing_id} * 2",
    });
    await expose(baseId, ["customers", "addresses"]);
    const types = async () =>
      Object.fromEntries(
        (await fieldsOf(baseId, "orders")).map((field) => [
          field.label,
          field.fieldType,
        ]),
      );
    expect(await types()).toMatchObject({
      customer_id: "number",
      billing_id: "number",
      shipping_id: "relation_one_to_many",
    });
    // Refreshed while they are read, they stay; then each becomes a link.
    expect((await refreshExposedTable(deps, actor, ordersId)).changed).toEqual(
      [],
    );
    await arrange(ordersId, {});
    const orders = await db
      .selectFrom("dataTables")
      .selectAll()
      .where("id", "=", ordersId)
      .executeTakeFirstOrThrow();
    await trashColumn(db, actor, orders, twice.name);
    expect((await refreshExposedTable(deps, actor, ordersId)).changed).toEqual([
      "customer_id",
      "billing_id",
    ]);
    expect(await types()).toMatchObject({
      customer_id: "relation_one_to_many",
      billing_id: "relation_one_to_many",
    });
    // A second time changes nothing.
    expect((await refreshExposedTable(deps, actor, ordersId)).changed).toEqual(
      [],
    );
  });

  it("leaves a key to each thing that reads it, or gives it out", async () => {
    const { db, actor, deps } = source;
    const baseId = (await insertBase(db, actor, { name: "Readers" })).id;
    const [ordersId = ""] = await expose(baseId, ["orders"]);
    const write = <T>(work: (tx: AuditTx) => Promise<T>) =>
      withAudit(db, { userId: actor, tableId: ordersId, source: "web" }, work);
    const view = await db
      .selectFrom("views")
      .select("id")
      .where("tableId", "=", ordersId)
      .executeTakeFirstOrThrow();
    const reader = await db
      .insertInto("users")
      .values({ email: "reader@example.com", displayName: "Reader" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const filter = {
      conjunction: "and",
      conditions: [{ column: "customer_id", op: "is", value: "1" }],
    };
    const share = () =>
      createShare(db, { viewId: view.id, createdBy: actor, allowCopy: false });
    // A link that no longer opens gives nothing out.
    await revokeShare(db, actor, (await share()).id);
    /** Puts a line in one of the catalog's tables, and says how to undo it. */
    const row = async (
      table:
        | "attributions"
        | "rowTemplates"
        | "rowProposals"
        | "webhooks"
        | "dashboards",
      insert: (tx: AuditTx) => Promise<{ id: string }>,
    ) => {
      const { id } = await write(insert);
      return () =>
        write((tx) => tx.deleteFrom(table).where("id", "=", id).execute());
    };
    const hook = (settings: { includeValues: boolean; filter?: object }) =>
      row("webhooks", (tx) =>
        tx
          .insertInto("webhooks")
          .values({
            tableId: ordersId,
            createdBy: actor,
            kind: "http",
            target: "https://hooks.example.com/orders",
            events: ["row.created"],
            secretCiphertext: randomBytes(32),
            secretNonce: randomBytes(12),
            includeValues: settings.includeValues,
            filter: settings.filter ?? null,
          })
          .returning("id")
          .executeTakeFirstOrThrow(),
      );
    const readers: Record<string, () => Promise<() => Promise<unknown>>> = {
      "a rule of rows": () =>
        row("attributions", (tx) =>
          tx
            .insertInto("attributions")
            .values({
              userId: reader.id,
              role: "viewer",
              scope: "table",
              scopeId: ordersId,
              rowFilter: filter,
            })
            .returning("id")
            .executeTakeFirstOrThrow(),
        ),
      "a template": () =>
        row("rowTemplates", (tx) =>
          tx
            .insertInto("rowTemplates")
            .values({
              tableId: ordersId,
              name: "Usual",
              fieldValues: { customer_id: "1" },
            })
            .returning("id")
            .executeTakeFirstOrThrow(),
        ),
      "a proposed change": () =>
        row("rowProposals", (tx) =>
          tx
            .insertInto("rowProposals")
            .values({
              tableId: ordersId,
              rowId: "1",
              proposedBy: actor,
              fieldValues: { customer_id: "2" },
            })
            .returning("id")
            .executeTakeFirstOrThrow(),
        ),
      "a dashboard": () =>
        row("dashboards", async (tx) => {
          const dashboard = await tx
            .insertInto("dashboards")
            .values({ baseId, name: "Orders" })
            .returning("id")
            .executeTakeFirstOrThrow();
          await tx
            .insertInto("dashboardWidgets")
            .values({
              dashboardId: dashboard.id,
              kind: "chart",
              title: "By customer",
              config: { tableId: ordersId, groupBy: "customer_id" },
            })
            .execute();
          return dashboard;
        }),
      "a public link": async () => {
        const { id } = await share();
        return () => revokeShare(db, actor, id);
      },
      "a webhook's filter": () => hook({ includeValues: false, filter }),
      "a webhook's values": () => hook({ includeValues: true }),
    };
    // A webhook that says only which row changed reads none of its fields.
    await hook({ includeValues: false });
    const refreshed = async () =>
      (await refreshExposedTable(deps, actor, ordersId)).changed;
    const undone = [];
    for (const read of Object.values(readers)) undone.push(await read());
    await expose(baseId, ["customers"]);
    for (const undo of undone) await undo();
    for (const [name, read] of Object.entries(readers)) {
      const undo = await read();
      expect(await refreshed(), name).toEqual([]);
      expect(await typeOf(baseId, "orders", "customer_id"), name).toBe(
        "number",
      );
      await undo();
    }
    expect(await refreshed()).toEqual(["customer_id"]);
  });

  it("leaves in the trash a key put there", async () => {
    const { db, actor, deps } = source;
    const baseId = (await insertBase(db, actor, { name: "Binned" })).id;
    const [ordersId = ""] = await expose(baseId, ["orders"]);
    const orders = await db
      .selectFrom("dataTables")
      .selectAll()
      .where("id", "=", ordersId)
      .executeTakeFirstOrThrow();
    await trashColumn(db, actor, orders, "customer_id");
    await expose(baseId, ["customers"]);
    expect((await refreshExposedTable(deps, actor, ordersId)).changed).toEqual(
      [],
    );
    expect(await typeOf(baseId, "orders", "customer_id")).toBeUndefined();
    expect(
      (await fieldsOf(baseId, "customers")).map((field) => field.name),
    ).not.toContain("orders_customer_id");
  });

  it("names rows by another field once their key is a link", async () => {
    const { db, actor } = source;
    const baseId = (await insertBase(db, actor, { name: "Keys" })).id;
    const [scoresId = ""] = await expose(baseId, ["scores"]);
    const primary = async () =>
      (
        await db
          .selectFrom("dataColumns")
          .select("label")
          .where("tableId", "=", scoresId)
          .where("isPrimary", "=", true)
          .execute()
      ).map((field) => field.label);
    expect(await primary()).toEqual(["customer_id"]);
    await expose(baseId, ["customers"]);
    expect(await primary()).toEqual(["points"]);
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
