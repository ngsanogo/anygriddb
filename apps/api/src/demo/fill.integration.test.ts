/**
 * The demo, as the two people who sign in to it find it: opened with no
 * second factor to set up first, its rows along their circuit, a field its
 * reader is never shown. An instance in use stays as it is.
 */
import type { Database } from "@anygriddb/db";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
} from "vitest";
import { createTestDatabase } from "../test-database.js";
import {
  errorCode,
  plainBrowsers,
  type TestBrowser,
} from "../trpc/caller.test-helpers.js";
import { CORRECTED, SAMPLE_COUNT, sampleStep } from "./content.js";
import { DEMO_PEOPLE, fillDemo } from "./fill.js";
import {
  CONDITION_COUNT,
  CORRECTED_FINDING,
  conditionStep,
} from "./observations.js";

const PASSWORD = "correct horse battery staple";

describe("a demo", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let owner: TestBrowser;
  let reader: TestBrowser;
  let samples = "";
  let people = "";
  let conditions = "";
  const browser = plainBrowsers(() => db);

  const read = async (who: TestBrowser) =>
    (
      await who.call().rows.read({
        tableId: samples,
        sort: [{ column: "code", direction: "asc" }],
        limit: 100,
      })
    ).rows;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase("demo"));
    expect(await fillDemo(db, PASSWORD)).toBe("filled");
    owner = browser();
    reader = browser();
    for (const [who, { email }] of [
      [owner, DEMO_PEOPLE.owner],
      [reader, DEMO_PEOPLE.reader],
    ] as const) {
      expect(
        await who.call().auth.login({ email, password: PASSWORD }),
      ).toMatchObject({ status: "session" });
    }
    const bases = await owner.call().catalog.list();
    const water = bases.find((base) => base.name === "Water quality");
    const clinic = bases.find((base) => base.name === "Clinic observations");
    samples = water?.tables.find((table) => table.name === "Samples")?.id ?? "";
    people = clinic?.tables.find((table) => table.name === "People")?.id ?? "";
    conditions =
      clinic?.tables.find((table) => table.name === "Conditions")?.id ?? "";
    expect(samples).not.toBe("");
    expect(people).not.toBe("");
    expect(conditions).not.toBe("");
  }, 180_000);

  afterAll(async () => {
    await close?.();
  });

  it("opens on its rows, each along the circuit", async () => {
    const rows = await read(owner);
    expect(rows).toHaveLength(SAMPLE_COUNT);
    expect(rows.map((row) => row.ag_status)).toEqual(
      rows.map((_, index) => sampleStep(index)),
    );
    // Every sample has its site, and a site its figures.
    expect(rows.every((row) => row.site !== null)).toBe(true);
    const corrected = rows[CORRECTED.sample];
    expect(Number(corrected?.nitrates)).toBe(CORRECTED.read);
    const { events } = await owner.call().rows.audit({
      tableId: samples,
      recordId: String(corrected?.id),
    });
    expect(events.map((event) => event.reason)).toContain(
      "Typed without its decimal point",
    );
  });

  it("lets its owner work at once, and keeps Administration shut", async () => {
    await owner.call().rows.insert({
      tableId: samples,
      values: { code: "W-0100" },
    });
    await owner.call().catalog.createBase({ name: "Mine" });
    expect(await errorCode(owner.call().admin.audit({}))).toBe("access_denied");
  });

  it("opens on its clinic findings, each along the circuit", async () => {
    const rows = (
      await owner.call().rows.read({
        tableId: conditions,
        sort: [{ column: "code", direction: "asc" }],
        limit: 100,
      })
    ).rows;
    expect(rows).toHaveLength(CONDITION_COUNT);
    expect(rows.map((row) => row.ag_status)).toEqual(
      rows.map((_, index) => conditionStep(index)),
    );
    expect(rows.every((row) => row.visit !== null)).toBe(true);
    const corrected = rows[CORRECTED_FINDING.condition];
    expect(corrected?.finding).toBe(CORRECTED_FINDING.read);
    const { events } = await owner.call().rows.audit({
      tableId: conditions,
      recordId: String(corrected?.id),
    });
    expect(events.map((event) => event.reason)).toContain(
      "Typed as another finding",
    );
  });

  it("never shows its reader who took a sample, nor lets them write", async () => {
    const [seen] = await read(reader);
    const [whole] = await read(owner);
    expect(whole).toHaveProperty("taken_by", "Ada");
    expect(Object.keys(seen ?? {}).sort()).toEqual(
      Object.keys(whole ?? {})
        .filter((name) => name !== "taken_by")
        .sort(),
    );
    expect(
      await errorCode(
        reader.call().rows.insert({ tableId: samples, values: { code: "X" } }),
      ),
    ).toBe("access_denied");
  });

  it("never shows its reader the year a person was born", async () => {
    const seen = (
      await reader.call().rows.read({
        tableId: people,
        sort: [{ column: "code", direction: "asc" }],
        limit: 100,
      })
    ).rows;
    const whole = (
      await owner.call().rows.read({
        tableId: people,
        sort: [{ column: "code", direction: "asc" }],
        limit: 100,
      })
    ).rows;
    expect(whole[0]).toHaveProperty("born");
    expect(Object.keys(seen[0] ?? {}).sort()).toEqual(
      Object.keys(whole[0] ?? {})
        .filter((name) => name !== "born")
        .sort(),
    );
  });

  it("starts again as it was left, its passwords too", async () => {
    const before = await owner.call().catalog.list();
    expect(await fillDemo(db, "another password, as long")).toBe("kept");
    expect(await owner.call().catalog.list()).toEqual(before);
    const again = browser();
    expect(
      await errorCode(
        again.call().auth.login({
          email: DEMO_PEOPLE.owner.email,
          password: "another password, as long",
        }),
      ),
    ).toBe("invalid_credentials");
  });

  it("never touches an instance that has people of its own", async () => {
    const other = await createTestDatabase("demo_in_use");
    onTestFinished(other.close);
    await other.db
      .insertInto("users")
      .values({ email: "someone@example.org", displayName: "Someone" })
      .execute();
    expect(await fillDemo(other.db, PASSWORD)).toBe("in_use");
    expect(await other.db.selectFrom("bases").select("id").execute()).toEqual(
      [],
    );
  });
});
