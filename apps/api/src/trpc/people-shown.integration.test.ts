/**
 * Where the product shows people, through the real procedures on a
 * migrated database: by their names to the members of their base, in a
 * chart, a pivot table and an export, a lookup's included; and neither
 * name nor account to whoever opens a public link, nor a file's key.
 */
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { storeAttachment } from "../attachments.js";
import { loadBindings } from "../auth/access.js";
import { exportTable } from "../data-transfer.js";
import { DiskStore } from "../files/index.js";
import { type BaseWorld, baseWorld } from "./base-world.test-helpers.js";

describe("people, where they are shown", () => {
  let world: BaseWorld;
  let tasks = "";
  let stages = "";
  let dashboardId = "";
  let fileKey = "";

  const widget = async (kind: "chart" | "pivot", config: object) => {
    const { id } = await world.owner.call().dashboards.upsertWidget({
      dashboardId,
      title: "Who",
      kind,
      config: { tableId: tasks, ...config },
    });
    return world.viewer
      .call()
      .dashboards.widgetData({ dashboardId, widgetId: id });
  };

  beforeAll(async () => {
    world = await baseWorld("people_shown", "Works");
    const { owner, ownerId, viewerId, baseId } = world;
    const call = owner.call();
    const table = async (name: string) =>
      (
        await call.catalog.createTable({
          baseId,
          name,
          columns: [
            { name: "title", label: "Title", fieldType: "text" },
            { name: "lead", label: "Lead", fieldType: "user" },
            { name: "plans", label: "Plans", fieldType: "attachment" },
          ],
        })
      ).id;
    tasks = await table("Tasks");
    stages = await table("Stages");
    await call.catalog.addRelation({
      tableId: tasks,
      name: "stage",
      label: "Stage",
      kind: "many_to_many",
      targetTableId: stages,
    });
    for (const target of ["lead", "plans"]) {
      await call.catalog.addLookup({
        tableId: tasks,
        name: `stage_${target}`,
        label: `Stage's ${target}`,
        relation: "stage",
        target,
      });
    }
    const plan = await storeAttachment(
      world.db,
      new DiskStore(await mkdtemp(join(tmpdir(), "anygriddb-files-"))),
      {
        tableId: stages,
        userId: ownerId,
        filename: "plan.txt",
        bytes: Buffer.from("North is up"),
      },
    );
    fileKey = plan.key;
    const stage = await call.rows.insert({
      tableId: stages,
      values: { title: "Survey", lead: [viewerId], plans: [plan.key] },
    });
    // Vera's row first: by the accounts' ids, Olive would come first.
    for (const [title, lead] of [
      ["Dig", [viewerId]],
      ["Fill", [ownerId]],
      ["Plant", [ownerId]],
      ["Rest", null],
    ] as const) {
      const row = await call.rows.insert({
        tableId: tasks,
        values: { title, lead: lead ? [...lead] : null },
      });
      if (title === "Dig") {
        await call.rows.setLinks({
          tableId: tasks,
          rowId: row.id,
          column: "stage",
          targetIds: [stage.id],
        });
      }
    }
    dashboardId = (await call.dashboards.create({ baseId, name: "Who" })).id;
  }, 120_000);

  afterAll(async () => {
    await world.close();
  });

  it("puts a chart's and a pivot table's people in the order of their names, and says they are people", async () => {
    const { ownerId, viewerId } = world;
    expect(
      await widget("chart", { chartType: "bar", groupBy: "lead" }),
    ).toMatchObject({
      keyTypes: { category: "user", series: null },
      categories: [ownerId, viewerId, null],
      series: [{ name: "", values: [2, 1, 1] }],
    });
    expect(
      await widget("chart", {
        chartType: "bar",
        groupBy: "title",
        seriesBy: "stage_lead",
      }),
    ).toMatchObject({ keyTypes: { category: "text", series: "user" } });
    expect(
      await widget("pivot", { rowsBy: "lead", columnsBy: "created_by" }).catch(
        () => widget("pivot", { rowsBy: "lead" }),
      ),
    ).toMatchObject({
      keyTypes: { row: "user" },
      rows: [ownerId, viewerId, null],
    });
  });

  it("tells the page which fields hold people, a lookup included", async () => {
    const bases = await world.viewer.call().catalog.list();
    const columns =
      bases.flatMap((base) => base.tables).find((table) => table.id === tasks)
        ?.columns ?? [];
    expect(
      columns
        .filter((column) => column.holds === "people")
        .map((column) => column.name),
    ).toEqual(["lead", "stage_lead"]);
  });

  it("exports people by their names, a lookup's included", async () => {
    const { db, ownerId } = world;
    const table = await db
      .selectFrom("dataTables")
      .selectAll()
      .where("id", "=", tasks)
      .executeTakeFirstOrThrow();
    const path = join(
      await mkdtemp(join(tmpdir(), "anygriddb-people-")),
      "tasks.csv",
    );
    await exportTable(
      { db },
      { userId: ownerId, bindings: await loadBindings(db, ownerId) },
      table,
      {
        format: "csv",
        settings: { layout: { hiddenFields: ["plans", "stage_plans"] } },
      },
      { path, maxRows: 100 },
    );
    const [, dig, fill] = (await readFile(path, "utf8")).split(/\r?\n/);
    expect(dig).toBe("Dig,Vera Viewer,Survey,Vera Viewer");
    expect(fill).toBe("Fill,Olive Owner,,");
  });

  it("names a file wherever a field brings it, and only the table that keeps it", async () => {
    const { owner, db, ownerId } = world;
    const { rows } = await owner
      .call()
      .rows.read({ tableId: tasks, limit: 10 });
    const dig = rows.find((row) => row.title === "Dig");
    expect(dig?.stage_plans).toMatchObject([
      { key: fileKey, filename: "plan.txt", size: 11 },
    ]);
    const table = await db
      .selectFrom("dataTables")
      .selectAll()
      .where("id", "=", tasks)
      .executeTakeFirstOrThrow();
    const path = join(
      await mkdtemp(join(tmpdir(), "anygriddb-plans-")),
      "tasks.csv",
    );
    await exportTable(
      { db },
      { userId: ownerId, bindings: await loadBindings(db, ownerId) },
      table,
      {
        format: "csv",
        settings: {
          layout: {
            hiddenFields: ["lead", "plans", "stage", "stage_lead"],
          },
        },
      },
      { path, maxRows: 100 },
    );
    expect((await readFile(path, "utf8")).split(/\r?\n/)[1]).toBe(
      "Dig,plan.txt",
    );
  });

  it("names a file in its row's history, and leaves the key of one deleted for good", async () => {
    const { owner, db, ownerId } = world;
    const gone = await storeAttachment(
      db,
      new DiskStore(await mkdtemp(join(tmpdir(), "anygriddb-files-"))),
      {
        tableId: stages,
        userId: ownerId,
        filename: "sketch.txt",
        bytes: Buffer.from("Here"),
      },
    );
    const { id } = await owner.call().rows.insert({
      tableId: stages,
      values: { title: "Files", plans: [gone.key] },
    });
    const names = async () => {
      const { events } = await owner
        .call()
        .rows.audit({ tableId: stages, recordId: id });
      return events.map((event) => event.newValue);
    };
    expect(await names()).toMatchObject([
      { plans: [{ key: gone.key, filename: "sketch.txt" }] },
    ]);
    await db.deleteFrom("attachments").where("key", "=", gone.key).execute();
    expect(await names()).toMatchObject([
      { plans: [{ key: gone.key, filename: gone.key }] },
    ]);
  });

  it("gives nobody's name, nobody's account and no file's key to whoever opens a link", async () => {
    const { owner, ownerId, viewerId, baseId } = world;
    const call = owner.call();
    const { views } = await call.catalog.views({ tableId: tasks });
    const viewId = views[0]?.id ?? "";
    await call.catalog.updateView({
      viewId,
      config: {
        fieldOrder: ["lead", "title"],
        filter: {
          conjunction: "and",
          conditions: [{ column: "lead", op: "is_not_empty" }],
        },
      },
    });
    const view = await call.catalog.createShare({ viewId });
    const base = await call.catalog.createBaseShare({ baseId });
    const opened = await call.share.open({ token: view.token });
    const rows = await call.share.rows({ token: view.token });
    const whole = await call.share.openBase({ token: base.token });
    const read = await call.share.baseRows({
      token: base.token,
      tableId: tasks,
    });
    expect(opened.columns.map((column) => column.name)).toEqual([
      "title",
      "plans",
      "stage",
      "stage_plans",
    ]);
    // Its filter on people still holds: the row without any is not given.
    expect(rows.rows.map((row) => row.title).sort()).toEqual([
      "Dig",
      "Fill",
      "Plant",
    ]);
    expect(read.total).toBe(4);
    const given = JSON.stringify([opened, rows, whole, read]);
    for (const secret of [
      ownerId,
      viewerId,
      "Olive",
      "Vera",
      "lead",
      fileKey,
    ]) {
      expect(given).not.toContain(secret);
    }
  });

  it("keeps the answer a link's form shows, whatever the fields it leaves out", async () => {
    const { owner, baseId } = world;
    const call = owner.call();
    const { id: tableId } = await call.catalog.createTable({
      baseId,
      name: "Requests",
      columns: [
        { name: "title", label: "Title", fieldType: "text" },
        { name: "origin", label: "Origin", fieldType: "text" },
        { name: "lead", label: "Lead", fieldType: "user" },
        { name: "detail", label: "Detail", fieldType: "text" },
        { name: "extra", label: "Extra", fieldType: "text" },
      ],
    });
    const when = (column: string) => ({
      conjunction: "and" as const,
      conditions: [{ column, op: "is_not_empty" as const }],
    });
    const form = await call.catalog.createView({
      tableId,
      name: "Ask",
      viewType: "form",
      config: {
        form: {
          fields: [
            { column: "title" },
            { column: "origin", hidden: true },
            { column: "lead", required: true },
            { column: "detail", showIf: when("origin") },
            { column: "extra", showIf: when("lead") },
          ],
        },
      },
    });
    const { token } = await call.catalog.createShare({ viewId: form.id });
    const opened = await call.share.open({ token });
    expect(opened.columns.map((column) => column.name)).toEqual([
      "title",
      "detail",
      "extra",
    ]);
    await call.share.submit({
      token,
      values: { title: "Laptop", detail: "Sent", extra: "Sent too" },
    });
    const { rows } = await call.rows.read({ tableId, limit: 10 });
    expect(rows).toMatchObject([
      { title: "Laptop", detail: "Sent", extra: "Sent too", lead: null },
    ]);
  });
});
