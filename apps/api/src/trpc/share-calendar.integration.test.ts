/**
 * A calendar's public link, through the real router on a migrated
 * database: it says which dates its page places rows by, while it shows
 * them, and gives the rows of the days asked and no other, under the
 * view's own filter.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { keyRing } from "../auth/key-ring.js";
import type { Env } from "../env.js";
import { createTestDatabase } from "../test-database.js";
import {
  browserFactory,
  enrollTotp,
  errorCode,
} from "./caller.test-helpers.js";

const suffix = randomBytes(6).toString("hex");
const PASSWORD = "correct horse battery staple";
// The page of November 2026: Monday 26 October to Sunday 6 December.
const NOVEMBER = { from: "2026-10-26", to: "2026-12-06" };

describe("a calendar's public link", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  const env = {
    AUTH_ENCRYPTION_KEY: keyRing(randomBytes(32)),
    PUBLIC_URL: "https://grid.example.org",
  } as unknown as Env;
  const hub = {
    closeUser: () => 0,
    closeAllBut: () => 0,
    closeSession: () => 0,
  };
  const browser = browserFactory({ db: () => db, env, hub });
  const owner = browser();
  const visitor = browser();
  let tableId = "";
  let gridId = "";

  /** A calendar of the table with these settings, and its link. */
  const calendarLink = async (
    name: string,
    config: Record<string, unknown>,
  ) => {
    const view = await owner
      .call()
      .catalog.createView({ tableId, name, viewType: "calendar" });
    await owner.call().catalog.updateView({ viewId: view.id, config });
    return (await owner.call().catalog.createShare({ viewId: view.id })).token;
  };

  /** The dates the link's page places its rows by, as it says them. */
  const calendarOf = async (token: string) => {
    const link = await visitor.call().share.open({ token });
    if (link.locked) throw new Error("the link is locked");
    return link.view.calendar;
  };

  /** The names of the rows a link gives, in their order by name. */
  const named = async (
    token: string,
    asked: { days?: { from: string; to: string }; timeZone?: string } = {},
  ) => {
    const page = await visitor.call().share.rows({ token, ...asked });
    return {
      names: page.rows.map((row) => String(row.title)).sort(),
      total: page.total,
    };
  };

  beforeAll(async () => {
    const created = await createTestDatabase("share_calendar");
    db = created.db;
    close = created.close;
    await owner.signUpFirst({
      email: `owner-${suffix}@example.org`,
      displayName: "Olive Owner",
      password: PASSWORD,
    });
    await enrollTotp(owner);
    const baseId = (await owner.call().catalog.createBase({ name: "Events" }))
      .id;
    tableId = (
      await owner.call().catalog.createTable({
        baseId,
        name: "Talks",
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "starts", label: "Starts", fieldType: "date" },
          { name: "ends", label: "Ends", fieldType: "date" },
          { name: "doors", label: "Doors", fieldType: "datetime" },
        ],
      })
    ).id;
    const rows: Record<string, string>[] = [
      { title: "Before", starts: "2026-10-01", ends: "2026-10-05" },
      // Begun before the days shown, it ends among them.
      { title: "Across", starts: "2026-10-20", ends: "2026-11-03" },
      { title: "Inside", starts: "2026-11-10" },
      { title: "After", starts: "2026-12-20" },
      // The last half hour of 6 December in UTC, the next day in Paris.
      { title: "Late", doors: "2026-12-06T23:30:00Z" },
      { title: "Undated" },
    ];
    for (const values of rows) {
      await owner.call().rows.insert({ tableId, values });
    }
    const [grid] = (await owner.call().catalog.views({ tableId })).views;
    gridId = grid?.id ?? "";
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("says which dates its page places rows by, and gives the rows of the days asked", async () => {
    const token = await calendarLink("Agenda", {
      startColumn: "starts",
      endColumn: "ends",
    });
    expect(await calendarOf(token)).toEqual({
      start: "starts",
      end: "ends",
      ordered: false,
    });
    expect(await named(token, { days: NOVEMBER })).toEqual({
      names: ["Across", "Inside"],
      total: 2,
    });
    // Asked without days, it gives its rows as it always did.
    expect((await named(token)).total).toBe(6);
  });

  it("leaves each row on the day it starts when the link does not show where it ends", async () => {
    const token = await calendarLink("Starts only", {
      startColumn: "starts",
      endColumn: "ends",
      hiddenFields: ["ends"],
    });
    expect(await calendarOf(token)).toEqual({
      start: "starts",
      ordered: false,
    });
    // "Across" began before these days: its end, kept from the link,
    // brings it to none of them.
    expect((await named(token, { days: NOVEMBER })).names).toEqual(["Inside"]);
  });

  it("is no calendar, and takes no days, when the link does not show the date", async () => {
    const token = await calendarLink("No date", {
      startColumn: "starts",
      hiddenFields: ["starts"],
    });
    expect(await calendarOf(token)).toBeNull();
    expect(
      await errorCode(visitor.call().share.rows({ token, days: NOVEMBER })),
    ).toBe("invalid_filter");
    // Its rows are still read, as cards.
    expect((await named(token)).total).toBe(6);
  });

  it("takes days for a calendar only", async () => {
    const { token } = await owner
      .call()
      .catalog.createShare({ viewId: gridId });
    expect(await calendarOf(token)).toBeNull();
    expect(
      await errorCode(visitor.call().share.rows({ token, days: NOVEMBER })),
    ).toBe("invalid_filter");
    expect((await named(token)).total).toBe(6);
  });

  it("keeps the view's own filter under the days", async () => {
    const token = await calendarLink("Filtered", {
      startColumn: "starts",
      endColumn: "ends",
      filter: {
        conjunction: "and",
        conditions: [{ column: "title", op: "is", value: "Inside" }],
      },
    });
    expect(await named(token, { days: NOVEMBER })).toEqual({
      names: ["Inside"],
      total: 1,
    });
  });

  it("counts a moment's day where the visitor is", async () => {
    const token = await calendarLink("Doors", { startColumn: "doors" });
    expect(await calendarOf(token)).toEqual({
      start: "doors",
      ordered: false,
    });
    expect(
      (await named(token, { days: NOVEMBER, timeZone: "UTC" })).names,
    ).toEqual(["Late"]);
    expect(
      (await named(token, { days: NOVEMBER, timeZone: "Europe/Paris" })).names,
    ).toEqual([]);
  });

  it("says that its view orders its rows, for a day to keep that order", async () => {
    const token = await calendarLink("By name", {
      startColumn: "starts",
      sort: [{ column: "title", direction: "desc" }],
    });
    expect(await calendarOf(token)).toEqual({ start: "starts", ordered: true });
  });

  it("refuses more days than a month's page, and days out of their order", async () => {
    const token = await calendarLink("Bounds", { startColumn: "starts" });
    for (const days of [
      { from: "2026-10-26", to: "2026-12-07" },
      { from: "2026-01-01", to: "2026-12-31" },
      { from: "2026-11-10", to: "2026-11-09" },
      { from: "2026-11-31", to: "2026-12-01" },
    ]) {
      expect(await errorCode(visitor.call().share.rows({ token, days }))).toBe(
        "BAD_REQUEST",
      );
    }
  });
});
