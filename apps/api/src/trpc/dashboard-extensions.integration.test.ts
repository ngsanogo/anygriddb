/**
 * An operator's extension on a dashboard (ADR 0240), through the real
 * router on a migrated database: who is told what is installed, what a
 * widget may name, and what its reader is answered.
 */
import { randomBytes } from "node:crypto";
import type { InstalledExtension } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Extensions } from "../extensions.js";
import { type BaseWorld, baseWorld } from "./base-world.test-helpers.js";
import {
  errorCode,
  plainBrowsers,
  signUpProved,
  type TestBrowser,
} from "./caller.test-helpers.js";
import { appRouter } from "./router.js";

const GAUGE: InstalledExtension = {
  id: "gauge",
  name: "Gauge",
  version: "1.2.0",
  description: "A figure against its goal.",
  entry: "index.html",
  reads: "rows",
  options: [{ key: "unit", label: "Unit" }],
};
const INSTALLED: Extensions = {
  dir: "/srv/extensions",
  unread: false,
  installed: [GAUGE],
  refused: [{ folder: "Bad_Name", reason: "name" }],
};

describe("an extension on a dashboard", () => {
  let world: BaseWorld;
  let db: Database;
  let owner: TestBrowser;
  let viewer: TestBrowser;
  let stranger: TestBrowser;
  let baseId = "";
  let tableId = "";
  let viewId = "";
  let otherViewId = "";
  let dashboardId = "";

  /** Calls as `page` would, on an instance that holds these extensions. */
  const on = (page: TestBrowser, extensions: Extensions | null = INSTALLED) =>
    appRouter.createCaller({
      ...page.context(),
      ...(extensions ? { extensions } : {}),
    });

  /** The view a new table is made with. */
  async function firstViewOf(id: string): Promise<string> {
    const { views } = await owner.call().catalog.views({ tableId: id });
    const first = views[0];
    if (!first) throw new Error("a new table has a view");
    return first.id;
  }

  const widget = (config: Record<string, unknown>, title = "Weight") =>
    on(owner).dashboards.upsertWidget({
      dashboardId,
      title,
      kind: "extension",
      config,
    });

  beforeAll(async () => {
    world = await baseWorld("dashboard_extensions", "Stock");
    ({ db, owner, viewer, baseId } = world);
    const made = await owner.call().catalog.createTable({
      baseId,
      name: "Parcels",
      columns: [
        { name: "title", label: "Title", fieldType: "text" },
        { name: "weight", label: "Weight", fieldType: "number" },
      ],
    });
    tableId = made.id;
    viewId = await firstViewOf(tableId);
    const other = await owner.call().catalog.createTable({
      baseId,
      name: "Carriers",
      columns: [{ name: "title", label: "Title", fieldType: "text" }],
    });
    otherViewId = await firstViewOf(other.id);
    dashboardId = (
      await owner.call().dashboards.create({ baseId, name: "Shipping" })
    ).id;
    stranger = plainBrowsers(() => db)();
    await signUpProved(stranger, db, {
      email: `stranger-${randomBytes(6).toString("hex")}@example.org`,
      displayName: "Sam Stranger",
      password: "correct horse battery staple",
    });
  }, 120_000);

  afterAll(async () => {
    await world.close();
  });

  it("tells who may arrange the base's dashboards what the operator installed", async () => {
    expect(await on(owner).dashboards.extensions({ baseId })).toEqual({
      extensions: [GAUGE],
    });
    // Nothing of the folder, nor of what was left out of it.
    expect(
      JSON.stringify(await on(owner).dashboards.extensions({ baseId })),
    ).not.toMatch(/srv|Bad_Name/);
    expect(await on(owner, null).dashboards.extensions({ baseId })).toEqual({
      extensions: [],
    });
  });

  it("tells neither who only reads the base, nor a stranger", async () => {
    expect(await errorCode(on(viewer).dashboards.extensions({ baseId }))).toBe(
      "access_denied",
    );
    // A stranger is answered as for a base that does not exist.
    const invented = "01a2abd4-0000-7000-8000-000000000000";
    const refused = await errorCode(
      on(stranger).dashboards.extensions({ baseId: invented }),
    );
    expect(refused).not.toBe("ok");
    expect(
      await errorCode(on(stranger).dashboards.extensions({ baseId })),
    ).toBe(refused);
  });

  it("draws an installed extension on a view of the base, with the texts it asks for", async () => {
    const made = await widget({
      extensionId: "gauge",
      tableId,
      viewId,
      options: { unit: "kg" },
    });
    expect(made).toMatchObject({
      kind: "extension",
      title: "Weight",
      // The size an extension takes when none is given.
      w: 6,
      h: 4,
      config: {
        extensionId: "gauge",
        tableId,
        viewId,
        options: { unit: "kg" },
      },
    });
    const told = await on(viewer).dashboards.widgetData({
      dashboardId,
      widgetId: made.id,
    });
    // The page reads the view's rows itself, as its reader: none here.
    expect(told).toEqual({
      kind: "extension",
      tableId,
      viewId,
      extensionId: "gauge",
      options: { unit: "kg" },
      extension: GAUGE,
    });
  });

  it("refuses an extension this instance does not hold, and settings that are not an extension's", async () => {
    const refusals: Array<[Record<string, unknown>, string]> = [
      [{ extensionId: "radar", tableId, viewId }, "unknown_extension"],
      [{ extensionId: "Bad_Name", tableId, viewId }, "BAD_REQUEST"],
      [{ extensionId: "gauge", tableId }, "BAD_REQUEST"],
      [{ extensionId: "gauge", tableId, viewId: otherViewId }, "unknown_view"],
      [
        { extensionId: "gauge", tableId, viewId, column: "weight" },
        "BAD_REQUEST",
      ],
      [
        { extensionId: "gauge", tableId, viewId, options: { Unit: "kg" } },
        "BAD_REQUEST",
      ],
      [
        {
          extensionId: "gauge",
          tableId,
          viewId,
          options: { unit: "k".repeat(201) },
        },
        "BAD_REQUEST",
      ],
    ];
    for (const [config, code] of refusals) {
      expect(
        await errorCode(widget(config, "Refused")),
        JSON.stringify(config),
      ).toBe(code);
    }
    // On an instance that holds none, every extension is unknown.
    expect(
      await errorCode(
        on(owner, null).dashboards.upsertWidget({
          dashboardId,
          title: "Refused",
          kind: "extension",
          config: { extensionId: "gauge", tableId, viewId },
        }),
      ),
    ).toBe("unknown_extension");
    const { widgets } = await on(owner).dashboards.get({ dashboardId });
    expect(widgets.map((item) => item.title)).not.toContain("Refused");
  });

  it("places no extension for who only reads the base, nor for a stranger", async () => {
    const config = { extensionId: "gauge", tableId, viewId };
    const place = (page: TestBrowser) =>
      on(page).dashboards.upsertWidget({
        dashboardId,
        title: "Theirs",
        kind: "extension",
        config,
      });
    expect(await errorCode(place(viewer))).toBe("access_denied");
    expect(await errorCode(place(stranger))).toBe("unknown_dashboard");
  });

  it("says an extension is gone where its widget is drawn, once the operator took it away", async () => {
    const made = await widget(
      { extensionId: "gauge", tableId, viewId },
      "Left",
    );
    const told = await on(viewer, null).dashboards.widgetData({
      dashboardId,
      widgetId: made.id,
    });
    expect(told).toMatchObject({
      kind: "extension",
      extensionId: "gauge",
      extension: null,
    });
    // The widget keeps the extension it draws: its title and its view are
    // changed still, and it is the same widget when the extension is back.
    const kept = (config: Record<string, unknown>, widgetId?: string) =>
      on(owner, null).dashboards.upsertWidget({
        dashboardId,
        ...(widgetId ? { widgetId } : {}),
        title: "Left behind",
        kind: "extension",
        config,
      });
    const renamed = await kept(
      { extensionId: "gauge", tableId, viewId, options: { unit: "kg" } },
      made.id,
    );
    expect(renamed).toMatchObject({
      id: made.id,
      title: "Left behind",
      config: { extensionId: "gauge", options: { unit: "kg" } },
    });
    // It is given no other the instance lacks, and no widget is made for
    // one: neither by naming this widget, nor a widget that draws none.
    expect(
      await errorCode(kept({ extensionId: "map", tableId, viewId }, made.id)),
    ).toBe("unknown_extension");
    expect(
      await errorCode(kept({ extensionId: "gauge", tableId, viewId })),
    ).toBe("unknown_extension");
    const embedded = await on(owner).dashboards.upsertWidget({
      dashboardId,
      title: "A view",
      kind: "view_embed",
      config: { tableId, viewId },
    });
    expect(
      await errorCode(
        kept({ extensionId: "gauge", tableId, viewId }, embedded.id),
      ),
    ).toBe("unknown_extension");
    await on(owner).dashboards.deleteWidget({
      dashboardId,
      widgetId: embedded.id,
    });
    await on(owner, null).dashboards.deleteWidget({
      dashboardId,
      widgetId: made.id,
    });
  });

  it("answers nothing of an extension's widget to a stranger, and names a view in the trash", async () => {
    const made = await widget(
      { extensionId: "gauge", tableId, viewId },
      "Seen",
    );
    expect(
      await errorCode(
        on(stranger).dashboards.widgetData({ dashboardId, widgetId: made.id }),
      ),
    ).toBe("unknown_dashboard");
    const spare = await owner.call().catalog.createView({
      tableId,
      name: "Spare",
      viewType: "grid",
    });
    const onSpare = await widget(
      { extensionId: "gauge", tableId, viewId: spare.id },
      "Spare",
    );
    await owner.call().catalog.deleteView({ viewId: spare.id });
    expect(
      await errorCode(
        on(owner).dashboards.widgetData({ dashboardId, widgetId: onSpare.id }),
      ),
    ).toBe("unknown_view");
  });
});
