/**
 * The days of a dashboard, against a real database: a time late in the
 * evening belongs to the reader's day, in a chart, in a pivot table and
 * behind a filter on a day, as it does in the grid; UTC's for a browser
 * that cannot say where it is.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type BaseWorld, baseWorld } from "./base-world.test-helpers.js";

describe("the days of a dashboard", () => {
  let world: BaseWorld;
  let tableId = "";
  let dashboardId = "";

  const read = async (
    kind: "chart" | "pivot" | "metric",
    config: Record<string, unknown>,
    timeZone?: string,
  ) => {
    const call = world.owner.call();
    const widget = await call.dashboards.upsertWidget({
      dashboardId,
      title: "Sales",
      kind,
      config: { tableId, ...config },
    });
    return (await call.dashboards.widgetData({
      dashboardId,
      widgetId: widget.id,
      timeZone,
    })) as Record<string, unknown>;
  };

  beforeAll(async () => {
    world = await baseWorld("days", "Shop");
    const { owner, baseId } = world;
    tableId = (
      await owner.call().catalog.createTable({
        baseId,
        name: "Orders",
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "sold_at", label: "Sold at", fieldType: "datetime" },
        ],
      })
    ).id;
    await owner.call().rows.insertMany({
      tableId,
      rows: [
        { title: "Noon", sold_at: "2026-07-01T12:00:00Z" },
        // Half past one in the morning of the 2nd in Paris.
        { title: "Late", sold_at: "2026-07-01T23:30:00Z" },
      ],
    });
    dashboardId = (
      await owner.call().dashboards.create({ baseId, name: "Sales" })
    ).id;
  }, 120_000);

  afterAll(async () => {
    await world.close();
  });

  it("groups a chart's times by the reader's day", async () => {
    const days = async (timeZone?: string) =>
      JSON.stringify(
        await read("chart", { groupBy: "sold_at", fn: "count_all" }, timeZone),
      ).match(/2026-07-0\d/g);
    expect(await days("Europe/Paris")).toEqual(["2026-07-01", "2026-07-02"]);
    expect(await days("UTC")).toEqual(["2026-07-01"]);
    expect(await days()).toEqual(["2026-07-01"]);
    expect(await days("Etc/Unknown")).toEqual(["2026-07-01"]);
  });

  it("groups a pivot table's lines by the reader's day", async () => {
    const rows = async (timeZone: string) =>
      (await read("pivot", { rowsBy: "sold_at", fn: "count_all" }, timeZone))
        .rows;
    expect(await rows("Europe/Paris")).toHaveLength(2);
    expect(await rows("UTC")).toHaveLength(1);
  });
});
