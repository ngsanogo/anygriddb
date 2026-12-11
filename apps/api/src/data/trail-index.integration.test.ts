/**
 * The indexes the trails' copy and the sign-in trail's collectors are read
 * by (ADRs 0120, 0174, 0175), built by the tables' owner beside the writes:
 * once missing, again once a build that stopped left one unusable, and by
 * one instance of several.
 */
import type { Database } from "@anygriddb/db";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SIGN_IN_INDEXES } from "../integrations/sign-in-feed.js";
import { TRAIL_INDEXES } from "../integrations/trail-shipping.js";
import { createTestDatabase } from "../test-database.js";
import { buildTrailIndex, trailsIndexed } from "./trail-index.js";

const NAMES = [...Object.keys(TRAIL_INDEXES), ...Object.keys(SIGN_IN_INDEXES)];

describe("the trails' indexes", () => {
  let db: Database;
  let asOwner: Database;
  let ownerUrl = "";
  let close: (() => Promise<void>) | undefined;

  /** Each index a trail is read by that exists, and whether it is usable. */
  async function indexes(): Promise<Record<string, boolean>> {
    const { rows } = await sql<{ name: string; valid: boolean }>`
      select c.relname as name, x.indisvalid as valid
        from pg_index x join pg_class c on c.oid = x.indexrelid
       where c.relname = any(${NAMES}::text[])`.execute(db);
    return Object.fromEntries(rows.map((row) => [row.name, row.valid]));
  }

  const everyOne = (valid: boolean) =>
    Object.fromEntries(NAMES.map((name) => [name, valid]));

  /** Builds as an instance starting does, and says what it told its log. */
  async function build(): Promise<string[]> {
    const told: string[] = [];
    const failed: unknown[] = [];
    await buildTrailIndex(db, ownerUrl, {
      info: (fields, message) => {
        told.push(`${(fields as { index: string }).index}: ${message}`);
      },
      error: (fields) => failed.push(fields),
    });
    expect(failed).toEqual([]);
    return told.sort();
  }

  beforeAll(async () => {
    const created = await createTestDatabase("trail_index");
    db = created.db;
    asOwner = created.owner.db;
    ownerUrl = created.owner.url;
    close = created.close;
  });

  afterAll(async () => {
    await close?.();
  });

  it("are there on a new database, and none is built again", async () => {
    expect(NAMES.length).toBeGreaterThan(2);
    expect(await indexes()).toEqual(everyOne(true));
    expect(await trailsIndexed(db)).toBe(true);
    expect(await build()).toEqual([]);
  });

  it("builds again what is missing and what a stopped build left unusable, and only that", async () => {
    const missing = NAMES[0] ?? "";
    const unusable = NAMES.at(-1) ?? "";
    await sql.raw(`drop index "${missing}"`).execute(asOwner);
    await sql
      .raw(
        `update pg_index set indisvalid = false where indexrelid = '"${unusable}"'::regclass`,
      )
      .execute(asOwner);
    expect(await trailsIndexed(db)).toBe(false);

    expect(await build()).toEqual(
      [
        `${missing}: trail index built`,
        `${unusable}: trail index built`,
      ].sort(),
    );
    expect(await indexes()).toEqual(everyOne(true));
    expect(await trailsIndexed(db)).toBe(true);
    // Each on its trail, as its reader asks.
    const { rows } = await sql<{ name: string; definition: string }>`
      select c.relname as name, pg_get_indexdef(c.oid) as definition
        from pg_class c where c.relname = any(${[missing, unusable]}::text[])`.execute(
      db,
    );
    const shapes = { ...TRAIL_INDEXES, ...SIGN_IN_INDEXES };
    for (const row of rows) {
      expect(row.definition).toContain(
        `ON public.${shapes[row.name]?.table ?? ""}`,
      );
      expect(row.definition).toContain("WHERE (write_order IS");
    }
  });

  it("leaves the work to the instance that started it first", async () => {
    const missing = NAMES[1] ?? "";
    await sql.raw(`drop index "${missing}"`).execute(asOwner);
    const other = new pg.Client({ connectionString: ownerUrl });
    await other.connect();
    try {
      await other.query("select pg_advisory_lock(hashtext($1))", [
        "anygriddb.trail_index",
      ]);
      expect(await build()).toEqual([]);
      expect(await trailsIndexed(db)).toBe(false);
    } finally {
      await other.end();
    }
    expect(await build()).toEqual([`${missing}: trail index built`]);
    expect(await indexes()).toEqual(everyOne(true));
  });
});
