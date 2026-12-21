/**
 * Reading what something was and putting it back asks what changing it
 * asks (ADR 0198): the permission of its kind, and for an automation or
 * a webhook what saving it asks, of the version put back. Whoever may
 * change fields reads and puts back the earlier versions of fields and
 * tables, and of nothing else.
 */
import type { Permission, RevertKind } from "@anygriddb/core";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withAudit } from "../data/audit-context.js";
import { adminBench } from "./admin-bench.test-helpers.js";
import {
  enrollTotp,
  errorCode,
  signUpProved,
  type TestBrowser,
} from "./caller.test-helpers.js";

const PASSWORD = "correct horse battery staple";
const TARGET = "https://1.1.1.1/hook";

const where = (column: string, value: string) => ({
  conjunction: "and" as const,
  conditions: [{ column, op: "is" as const, value }],
});

describe("an earlier version", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  const { browser, account, start } = adminBench("earlier_asks", PASSWORD);
  let admin: TestBrowser;
  let owner: TestBrowser;
  let ownerId = "";
  let baseId = "";
  let people = "";
  let payroll = "";
  /** Each kind's object, named once and renamed once by the owner. */
  const made = new Map<RevertKind, { id: string; name: string }>();
  let dashboardId = "";
  let widget = { x: 0, y: 0, w: 0, h: 0 };

  /** Someone who holds a made role on a base or a table, and nothing else. */
  async function holder(
    name: string,
    permissions: Permission[],
    scope: { scope: "base" | "table"; scopeId: string },
  ): Promise<{ page: TestBrowser; userId: string }> {
    const page = browser();
    const userId = await signUpProved(page, db, account(name));
    await enrollTotp(page);
    const role = await admin.call().admin.roles.create({ name, permissions });
    await withAudit(db, { userId: ownerId, source: "web" }, (tx) =>
      tx
        .insertInto("attributions")
        .values({ userId, madeRoleId: role.id, ...scope, givenBy: ownerId })
        .execute(),
    );
    return { page, userId };
  }

  /** The owner's earlier event of an object whose field `field` changed. */
  async function eventOf(kind: RevertKind, id: string, field: string) {
    const { events } = await owner.call().catalog.earlier({ kind, id });
    const event = events.find((item) =>
      item.changes.some((change) => change.field === field),
    );
    if (!event) throw new Error(`no earlier ${field} of ${kind}`);
    return event.id;
  }

  const read = (who: TestBrowser, kind: RevertKind, id: string) =>
    errorCode(who.call().catalog.earlier({ kind, id }));

  const putBack = async (
    who: TestBrowser,
    kind: RevertKind,
    id: string,
    field: string,
    seen: Record<string, unknown>,
  ) =>
    errorCode(
      who.call().catalog.revert({
        kind,
        id,
        eventId: await eventOf(kind, id, field),
        field,
        seen,
      }),
    );

  beforeAll(async () => {
    const bench = await start();
    ({ db, close } = bench);
    admin = bench.admin;
    owner = browser();
    ownerId = await signUpProved(owner, db, account("owner"));
    await enrollTotp(owner);
    baseId = (await owner.call().catalog.createBase({ name: "Office" })).id;
    const table = async (name: string, columns: string[]) =>
      (
        await owner.call().catalog.createTable({
          baseId,
          name,
          columns: columns.map((column) => ({
            name: column,
            label: column,
            fieldType: "text" as const,
          })),
        })
      ).id;
    people = await table("People", ["title", "team", "salary"]);
    payroll = await table("Payroll", ["title", "amount"]);

    await owner.call().catalog.updateBase({ baseId, name: "Office 2" });
    made.set("base", { id: baseId, name: "Office 2" });
    await owner.call().catalog.updateTable({ tableId: people, name: "Staff" });
    made.set("table", { id: people, name: "Staff" });

    const dashboard = await owner
      .call()
      .dashboards.create({ baseId, name: "Board" });
    dashboardId = dashboard.id;
    await owner.call().dashboards.update({ dashboardId, name: "Board 2" });
    made.set("dashboard", { id: dashboardId, name: "Board 2" });
    const config = { tableId: people, column: "title", fn: "count_filled" };
    const tile = await owner.call().dashboards.upsertWidget({
      dashboardId,
      title: "Heads",
      kind: "metric",
      config,
    });
    widget = { x: tile.x, y: tile.y, w: tile.w, h: tile.h };
    await owner.call().dashboards.upsertWidget({
      dashboardId,
      widgetId: tile.id,
      title: "Heads 2",
      kind: "metric",
      config,
      ...widget,
    });
    made.set("widget", { id: tile.id, name: "Heads 2" });

    const automation = await owner.call().automations.create({
      tableId: people,
      name: "Copy",
      enabled: false,
      trigger: { type: "row_created" },
      actions: [
        {
          type: "create_record",
          tableId: payroll,
          values: { title: "{{title}}" },
        },
      ],
    });
    await owner.call().automations.update({
      automationId: automation.id,
      name: "Copy 2",
      enabled: false,
      trigger: { type: "row_created" },
      actions: [
        {
          type: "create_record",
          tableId: payroll,
          values: { title: "{{title}}" },
        },
      ],
    });
    made.set("automation", { id: automation.id, name: "Copy 2" });

    const hook = await owner.call().catalog.createWebhook({
      tableId: people,
      kind: "http",
      target: TARGET,
      events: ["update"],
      name: "Feed",
      filter: where("salary", "high"),
    });
    await owner.call().catalog.updateWebhook({
      webhookId: hook.id,
      name: "Feed 2",
      filter: where("team", "north"),
    });
    made.set("webhook", { id: hook.id, name: "Feed 2" });
  }, 180_000);

  afterAll(async () => {
    await close?.();
  });

  /** What changing each kind's name asks, asked directly. */
  const changeName = (who: TestBrowser, kind: RevertKind, name: string) => {
    const id = made.get(kind)?.id ?? "";
    switch (kind) {
      case "base":
        return who.call().catalog.updateBase({ baseId: id, name });
      case "dashboard":
        return who.call().dashboards.update({ dashboardId: id, name });
      case "widget":
        return who.call().dashboards.upsertWidget({
          dashboardId,
          widgetId: id,
          title: name,
          kind: "metric",
          config: { tableId: people, column: "title", fn: "count_filled" },
          ...widget,
        });
      case "webhook":
        return who.call().catalog.updateWebhook({ webhookId: id, name });
      default:
        throw new Error(`no change of ${kind}`);
    }
  };

  const nameField = (kind: RevertKind) =>
    kind === "widget" ? "title" : "name";

  it.each<RevertKind>(["base", "dashboard", "widget", "automation", "webhook"])(
    "is neither read nor put back by whoever only changes fields: %s",
    async (kind) => {
      const keeper = await holder(
        `keeper-${kind}`,
        ["rows.read", "schema.manage"],
        {
          scope: "base",
          scopeId: baseId,
        },
      );
      const { id, name } = made.get(kind) ?? { id: "", name: "" };
      const field = nameField(kind);
      expect({
        read: await read(keeper.page, kind, id),
        putBack: await putBack(keeper.page, kind, id, field, {
          [field]: name,
        }),
      }).toEqual({ read: "access_denied", putBack: "access_denied" });
      if (kind !== "automation") {
        // The change itself asks the same.
        expect(await errorCode(changeName(keeper.page, kind, "Other"))).toBe(
          "access_denied",
        );
      }
      // Whoever may change it reads it.
      expect(await read(owner, kind, id)).toBe("ok");
    },
  );

  it("is read and put back by whoever changes fields, for a table", async () => {
    const keeper = await holder(
      "keeper-table",
      ["rows.read", "schema.manage"],
      {
        scope: "base",
        scopeId: baseId,
      },
    );
    expect(await read(keeper.page, "table", people)).toBe("ok");
    expect(
      await putBack(keeper.page, "table", people, "name", { name: "Staff" }),
    ).toBe("ok");
  });

  it("puts an automation back only for whoever may save it", async () => {
    // Who manages the automations of People and changes its fields, and
    // only reads Payroll, where the automation writes.
    const automator = await holder(
      "automator",
      [
        "rows.read",
        "rows.write",
        "data.export",
        "automations.manage",
        "schema.manage",
      ],
      { scope: "table", scopeId: people },
    );
    const reader = await admin.call().admin.roles.create({
      name: "Payroll reader",
      permissions: ["rows.read"],
    });
    await withAudit(db, { userId: ownerId, source: "web" }, (tx) =>
      tx
        .insertInto("attributions")
        .values({
          userId: automator.userId,
          madeRoleId: reader.id,
          scope: "table",
          scopeId: payroll,
          givenBy: ownerId,
        })
        .execute(),
    );
    const { id, name } = made.get("automation") ?? { id: "", name: "" };
    const saved = await errorCode(
      automator.page.call().automations.update({
        automationId: id,
        name: "Copy 3",
        enabled: false,
        trigger: { type: "row_created" },
        actions: [
          {
            type: "create_record",
            tableId: payroll,
            values: { title: "{{title}}" },
          },
        ],
      }),
    );
    expect(saved).not.toBe("ok");
    expect(await read(automator.page, "automation", id)).toBe("ok");
    expect(
      await putBack(automator.page, "automation", id, "name", { name }),
    ).toBe(saved);
    expect(await putBack(owner, "automation", id, "name", { name })).toBe("ok");
  });

  it("puts a webhook back only for whoever may export the table's rows", async () => {
    const hooker = await holder(
      "hooker",
      ["rows.read", "webhooks.manage", "schema.manage"],
      { scope: "table", scopeId: people },
    );
    const { id, name } = made.get("webhook") ?? { id: "", name: "" };
    expect(await errorCode(changeName(hooker.page, "webhook", "Other"))).toBe(
      "access_denied",
    );
    expect(await read(hooker.page, "webhook", id)).toBe("ok");
    expect(await putBack(hooker.page, "webhook", id, "name", { name })).toBe(
      "access_denied",
    );
  });

  it("shows no webhook's earlier filter to whoever a rule hides a field from", async () => {
    const watcher = await holder(
      "watcher",
      ["rows.read", "data.export", "webhooks.manage", "schema.manage"],
      { scope: "table", scopeId: people },
    );
    const columns = await db
      .selectFrom("dataColumns")
      .select("name")
      .where("tableId", "=", people)
      .where("deletedAt", "is", null)
      .execute();
    await owner.call().catalog.setTableAcl({
      tableId: people,
      userId: watcher.userId,
      rowFilter: null,
      columns: columns.map(({ name }) => ({
        column: name,
        access: name === "salary" ? ("hide" as const) : ("read" as const),
      })),
    });
    const { id } = made.get("webhook") ?? { id: "" };
    const seen = { filter: where("team", "north") };
    const changed = await errorCode(
      watcher.page.call().catalog.updateWebhook({
        webhookId: id,
        filter: where("salary", "high"),
      }),
    );
    expect(changed).toBe("invalid_webhook");
    // An earlier version may name the field: it is for those who see each.
    expect(await read(watcher.page, "webhook", id)).toBe("access_denied");
    expect(await putBack(watcher.page, "webhook", id, "filter", seen)).toBe(
      "access_denied",
    );
    // What is put back is held to what its change is: a field in the trash
    // is one the table does not have.
    await owner
      .call()
      .catalog.deleteColumn({ tableId: people, name: "salary" });
    expect(await putBack(owner, "webhook", id, "filter", seen)).toBe(
      "invalid_webhook",
    );
    const salary = await db
      .selectFrom("dataColumns")
      .select("id")
      .where("tableId", "=", people)
      .where("name", "=", "salary")
      .executeTakeFirstOrThrow();
    await owner.call().catalog.restore({ kind: "column", id: salary.id });
    expect(await putBack(owner, "webhook", id, "filter", seen)).toBe("ok");
  });
});
