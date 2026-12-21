/**
 * The sweep of files no row names, where two databases use one store: a
 * copy of an instance left on its bucket, or a database brought back.
 */
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { insertBase, insertTable } from "../data/schema-ops.js";
import { readSettings } from "../settings.js";
import { createTestDatabase } from "../test-database.js";
import { DiskStore } from "./disk.js";
import { storeIsShared } from "./marks.js";
import { isMark } from "./store.js";
import { sweepOrphanFiles } from "./sweep.js";
import { copyFiles } from "./transfer.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** The night the stories start. */
const START = Date.now() - 60 * DAY_MS;
const night = (count: number) => new Date(START + count * DAY_MS);
const noon = (count: number) => new Date(START + (count + 0.5) * DAY_MS);

describe("the sweep of a store two databases use", () => {
  let instance: Awaited<ReturnType<typeof createTestDatabase>>;
  let copy: Awaited<ReturnType<typeof createTestDatabase>>;
  let root: string;
  let files: DiskStore;

  beforeAll(async () => {
    [instance, copy] = await Promise.all([
      createTestDatabase("sweep"),
      createTestDatabase("sweep_copy"),
    ]);
  });
  afterAll(async () => {
    await Promise.all([instance.close(), copy.close()]);
  });
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "sweep-"));
    files = new DiskStore(root);
    for (const { db } of [instance, copy]) {
      await db
        .deleteFrom("instanceSettings")
        .where("key", "=", "fileStoreMark")
        .execute();
    }
    return () => rm(root, { recursive: true, force: true });
  });

  /** A file in the store since `at`, which no row names yet. */
  async function stored(at: Date): Promise<string> {
    const key = `att${randomBytes(24).toString("hex")}`;
    await files.put(key, Buffer.from(key), "text/plain");
    await utimes(join(root, key), at, at);
    return key;
  }

  /** A row of the instance names the file; the copy's database has none. */
  async function named(key: string): Promise<void> {
    const { db } = instance;
    const { id: owner } = await db
      .insertInto("users")
      .values({ email: `${key}@example.com`, displayName: "Owner" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const { id: baseId } = await insertBase(db, owner, { name: "Files" });
    const table = await insertTable(db, owner, {
      baseId,
      name: "Docs",
      columns: [{ name: "title", label: "Title", fieldType: "text" }],
    });
    await db
      .insertInto("attachments")
      .values({
        key,
        tableId: table.id,
        filename: "a.txt",
        mime: "text/plain",
        size: 1,
        createdBy: owner,
      })
      .execute();
  }

  /** One night's sweep, whose mark bears that night's date. */
  async function sweep(
    db: Database,
    now: Date,
    options: { dryRun?: boolean; force?: boolean } = {},
  ) {
    const before = new Set(await marks());
    const report = await sweepOrphanFiles(
      { db, files },
      {
        now,
        ...options,
        onError: (_key, error) => {
          throw error;
        },
      },
    );
    for (const key of await marks()) {
      if (!before.has(key)) await utimes(join(root, key), now, now);
    }
    return report;
  }

  const keys = async () => {
    const found: string[] = [];
    for await (const entry of files.list()) found.push(entry.key);
    return found;
  };
  const marks = async () => (await keys()).filter(isMark);

  /** What a copy of the instance's database knows of the store. */
  async function copied(): Promise<void> {
    const row = await instance.db
      .selectFrom("instanceSettings")
      .select("value")
      .where("key", "=", "fileStoreMark")
      .executeTakeFirstOrThrow();
    await copy.db
      .insertInto("instanceSettings")
      .values({ key: "fileStoreMark", value: JSON.stringify(row.value) })
      .execute();
  }

  it("deletes what no row names once it has been alone for seven days", async () => {
    const orphan = await stored(noon(-9));
    const kept = await stored(noon(-9));
    await named(kept);
    for (let count = 0; count < 7; count += 1) {
      const report = await sweep(instance.db, night(count));
      expect(report).toMatchObject({ removed: 0, kept: { count: 1 } });
      expect(report.kept).toMatchObject({ shared: false, until: night(7) });
    }
    expect(await keys()).toContain(orphan);
    expect(await sweep(instance.db, night(7))).toMatchObject({
      removed: 1,
      kept: null,
    });
    expect(await keys()).toEqual(expect.arrayContaining([kept]));
    expect(await keys()).not.toContain(orphan);
    // One mark, whatever the number of nights.
    expect(await marks()).toHaveLength(1);
  });

  it("never lets a copy delete what the instance was sent since", async () => {
    for (let count = 0; count < 9; count += 1) {
      await sweep(instance.db, night(count));
    }
    await copied();
    const sent = await stored(noon(8));
    await named(sent);
    // The copy goes first one night in two.
    for (let count = 9; count < 30; count += 1) {
      const pair = [instance.db, copy.db];
      if (count % 2 === 0) pair.reverse();
      for (const db of pair) await sweep(db, night(count));
      expect(await keys()).toContain(sent);
    }
    expect(await storeIsShared(instance.db)).toBe(true);
    expect(await storeIsShared(copy.db)).toBe(true);
    expect(await marks()).toHaveLength(2);
  });

  it("keeps both marks when the two sign at the same instant", async () => {
    for (let count = 0; count < 9; count += 1) {
      await sweep(instance.db, night(count));
    }
    await copied();
    const sent = await stored(noon(8));
    await named(sent);
    for (let count = 9; count < 20; count += 1) {
      await Promise.all([
        sweep(instance.db, night(count)),
        sweep(copy.db, night(count)),
      ]);
      expect(await keys()).toContain(sent);
    }
  });

  it("sweeps again seven days after the copy has gone", async () => {
    await sweep(instance.db, night(0));
    await sweep(copy.db, night(0));
    expect((await sweep(instance.db, night(1))).kept?.shared).toBe(true);
    const orphan = await stored(noon(0));
    // The copy's mark counts for two days, and is taken away after.
    expect((await sweep(instance.db, night(2))).kept?.shared).toBe(false);
    expect(await storeIsShared(instance.db)).toBe(false);
    expect(await marks()).toHaveLength(1);
    let count = 3;
    while ((await keys()).includes(orphan) && count < 30) {
      await sweep(instance.db, night(count));
      count += 1;
    }
    expect(count - 1).toBe(8);
  });

  it("gives a database brought back seven days before it deletes", async () => {
    for (let count = 0; count < 9; count += 1) {
      await sweep(instance.db, night(count));
    }
    await copied();
    // What the instance was sent after the moment it is brought back to.
    const sent = await stored(noon(9));
    await named(sent);
    for (let count = 9; count < 12; count += 1) {
      await sweep(instance.db, night(count));
    }
    const brought = await sweep(copy.db, night(12));
    expect(brought).toMatchObject({ removed: 0, kept: { shared: true } });
    for (let count = 13; count < 19; count += 1) {
      await sweep(copy.db, night(count));
      expect(await keys()).toContain(sent);
    }
    expect(await sweep(copy.db, night(19))).toMatchObject({ removed: 1 });
  });

  it("leaves a copy what came since the last mark, however long the instance was stopped", async () => {
    for (let count = 0; count < 9; count += 1) {
      await sweep(instance.db, night(count));
    }
    await copied();
    const old = await stored(noon(7));
    const sent = await stored(noon(8));
    await named(sent);
    // No night of the instance between: the copy finds no mark but its own.
    const report = await sweep(copy.db, night(12));
    expect(report).toMatchObject({ removed: 1, kept: null });
    expect(await keys()).toContain(sent);
    expect(await keys()).not.toContain(old);
  });

  it("waits seven days again on another store", async () => {
    for (let count = 0; count < 9; count += 1) {
      await sweep(instance.db, night(count));
    }
    for (const key of await marks()) await files.delete(key);
    const theirs = await stored(noon(1));
    expect(await sweep(instance.db, night(9))).toMatchObject({
      removed: 0,
      kept: { count: 1, shared: false, until: night(16) },
    });
    expect(await keys()).toContain(theirs);
  });

  it("leaves an empty database nothing to delete on a store it did not sign", async () => {
    const sent = await stored(noon(-30));
    expect(await sweep(copy.db, night(0))).toMatchObject({
      removed: 0,
      kept: { count: 1, shared: false },
    });
    expect(await keys()).toContain(sent);
  });

  it("deletes at once when told the store is its own, and signs nothing in a dry run", async () => {
    const orphan = await stored(noon(-3));
    await sweep(instance.db, night(0), { dryRun: true, force: true });
    expect(await marks()).toEqual([]);
    expect(await keys()).toContain(orphan);
    expect(await sweep(instance.db, night(0), { force: true })).toMatchObject({
      removed: 1,
      kept: null,
    });
    expect(await keys()).not.toContain(orphan);
  });

  it("does not delete from a store it cannot sign", async () => {
    const orphan = await stored(noon(-3));
    const unsigned = Object.assign(Object.create(files) as DiskStore, {
      put: () => Promise.reject(new Error("read only")),
    });
    await expect(
      sweepOrphanFiles(
        { db: instance.db, files: unsigned },
        { now: night(0), force: true, onError: () => undefined },
      ),
    ).rejects.toThrow("read only");
    expect(await keys()).toContain(orphan);
  });

  it("deletes a batch at a time while it walks the store, and reads only the marks first", async () => {
    const orphans = await Promise.all(
      Array.from({ length: 600 }, () => stored(noon(-3))),
    );
    await sweep(instance.db, night(0));
    const listed = { whole: 0, marks: 0, atFirstDelete: -1 };
    const watched = Object.assign(Object.create(files) as DiskStore, {
      async *list(folder?: "marks/") {
        for await (const entry of files.list(folder)) {
          if (folder) {
            expect(isMark(entry.key)).toBe(true);
            listed.marks += 1;
          } else {
            listed.whole += 1;
          }
          yield entry;
        }
      },
      delete: (key: string) => {
        // The last mark goes as the store is signed, before the walk.
        if (!isMark(key) && listed.atFirstDelete < 0) {
          listed.atFirstDelete = listed.whole;
        }
        return files.delete(key);
      },
    });
    const report = await sweepOrphanFiles(
      { db: instance.db, files: watched },
      { now: night(1), force: true, onError: () => undefined },
    );
    expect(report).toMatchObject({ checked: 600, removed: 600, kept: null });
    expect(listed.marks).toBe(1);
    expect(listed.whole).toBe(601);
    // The first batch went before the walk reached the end of the store.
    expect(listed.atFirstDelete).toBeGreaterThan(0);
    expect(listed.atFirstDelete).toBeLessThan(listed.whole);
    const left = new Set(await keys());
    expect(orphans.filter((key) => left.has(key))).toEqual([]);
  });

  it("keeps its mark out of the settings and of a copy of the store", async () => {
    await sweep(instance.db, night(0));
    expect(await readSettings(instance.db)).not.toHaveProperty("fileStoreMark");
    const target = await mkdtemp(join(tmpdir(), "sweep-to-"));
    const other = new DiskStore(target);
    const report = await copyFiles(files, other, {
      onError: (_key, error) => {
        throw error;
      },
    });
    expect(report).toMatchObject({ copied: 0, failed: 0 });
    await rm(target, { recursive: true, force: true });
  });
});
