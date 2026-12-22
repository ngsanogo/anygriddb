/**
 * Base snapshots past what one JSON document holds (ADR 0076), against a
 * real database: every table's rows written as the lines of their entry,
 * read back a batch at a time, and linked through the sequence numbers
 * they keep.
 */
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MAX_SNAPSHOT_INFLATED_BYTES,
  type SnapshotLine,
} from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DiskStore } from "../files/index.js";
import { createTestDatabase } from "../test-database.js";
import { withAudit } from "./audit-context.js";
import { importBaseSnapshot, writeBaseSnapshot } from "./base-snapshot.js";
import { loadEngine } from "./engine.js";
import { addRelation } from "./relations.js";
import { insertRows } from "./rows.js";
import { insertBase, insertTable } from "./schema-ops.js";
import { openStagedSnapshot, stageSnapshotFile } from "./snapshot-stage.js";
import { snapshotOf } from "./snapshot.test-helpers.js";
import { ZipReader, ZipWriter } from "./zip.js";

/** The rows an import may bring, as an instance holds them unless set. */
const IMPORT_ROWS = 1_000_000;
/** A record of a ZIP archive's central directory, as its bytes begin. */
const CENTRAL = Buffer.from([0x50, 0x4b, 0x01, 0x02]);

const suffix = randomBytes(6).toString("hex");
const TASKS = 2_500;

describe("snapshots read and written line by line", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let files: DiskStore;
  let owner = "";
  let baseId = "";

  /** A table's physical name and a link field's storage. */
  async function storage(tableId: string) {
    const { engine, rows } = await loadEngine(db, tableId, () => true);
    const physical = rows.tables.find((item) => item.id === tableId);
    if (!physical) throw new Error("no table");
    const relation = (name: string) => {
      const found = engine.table.columns.find((column) => column.name === name);
      if (!found?.relation) throw new Error(`no link ${name}`);
      return found.relation;
    };
    return { engine, physical: physical.physicalName, relation };
  }

  async function tablesOf(id: string) {
    const tables = await db
      .selectFrom("dataTables")
      .select(["id", "name"])
      .where("baseId", "=", id)
      .execute();
    const find = (name: string) => {
      const found = tables.find((table) => table.name === name);
      if (!found) throw new Error(`no table ${name}`);
      return found.id;
    };
    return { tasks: find("Tasks"), teams: find("Teams") };
  }

  /**
   * What a base's tasks are, in their order: each one's number, title,
   * team, parent, and the tasks it blocks, by title.
   */
  async function contentOf(id: string) {
    const { tasks, teams } = await tablesOf(id);
    const t = await storage(tasks);
    const m = await storage(teams);
    const team = t.relation("team").fkColumn ?? "";
    const parent = t.relation("parent").fkColumn ?? "";
    const junction = t.relation("blocks").junction ?? "";
    const result = await sql<{
      seq: string;
      title: string;
      team: string | null;
      parent: string | null;
      blocks: string[] | null;
    }>`select r."tableurdb_seq"::text as "seq", r."title", g."name" as "team", p."title" as "parent", (select array_agg(b."title" order by b."title") from ${sql.table(junction)} j join ${sql.table(t.physical)} b on b."id" = j."right_id" where j."left_id" = r."id") as "blocks" from ${sql.table(t.physical)} r left join ${sql.table(m.physical)} g on g."id" = r.${sql.ref(team)} left join ${sql.table(t.physical)} p on p."id" = r.${sql.ref(parent)} order by r."tableurdb_position", r."tableurdb_seq"`.execute(
      db,
    );
    return result.rows;
  }

  beforeAll(async () => {
    const created = await createTestDatabase("snapshot-lines");
    db = created.db;
    close = created.close;
    files = new DiskStore(await mkdtemp(join(tmpdir(), "tableurdb-files-")));
    owner = (
      await db
        .insertInto("users")
        .values({ email: `lines-${suffix}@example.com`, displayName: "Owner" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    baseId = (await insertBase(db, owner, { name: "Projets" })).id;
    const teams = (
      await insertTable(db, owner, {
        baseId,
        name: "Teams",
        columns: [{ name: "name", label: "Name", fieldType: "text" }],
      })
    ).id;
    const tasks = (
      await insertTable(db, owner, {
        baseId,
        name: "Tasks",
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "done", label: "Done", fieldType: "boolean" },
        ],
      })
    ).id;
    await addRelation(db, owner, {
      tableId: tasks,
      name: "team",
      label: "Team",
      kind: "one_to_many",
      targetTableId: teams,
      twoWay: true,
      inverseLabel: "Tasks",
    });
    await addRelation(db, owner, {
      tableId: tasks,
      name: "parent",
      label: "Parent",
      kind: "one_to_many",
      targetTableId: tasks,
      twoWay: false,
    });
    await addRelation(db, owner, {
      tableId: tasks,
      name: "blocks",
      label: "Blocks",
      kind: "many_to_many",
      targetTableId: tasks,
      twoWay: true,
      inverseLabel: "Blocked by",
    });

    const context = (tableId: string, physicalName: string) => ({
      userId: owner,
      tableId,
      physicalName,
      baseId,
      reason: null,
      source: "test",
    });
    const m = await storage(teams);
    await insertRows(db, m.engine, context(teams, m.physical), [
      { name: "Red" },
      { name: "Green" },
      { name: "Blue" },
    ]);
    const t = await storage(tasks);
    await insertRows(
      db,
      t.engine,
      context(tasks, t.physical),
      Array.from({ length: TASKS }, (_, index) => ({
        title: `Task ${String(index + 1).padStart(4, "0")}`,
        done: index % 3 === 0,
      })),
    );
    const team = t.relation("team").fkColumn ?? "";
    const parent = t.relation("parent").fkColumn ?? "";
    const junction = t.relation("blocks").junction ?? "";
    await withAudit(db, { userId: owner, tableId: tasks }, async (tx) => {
      // Each task in a team, a parent for one in ten, two tasks blocked by
      // each: more pairs than one statement links.
      await sql`update ${sql.table(t.physical)} r set ${sql.ref(team)} = g."id" from ${sql.table(m.physical)} g where g."tableurdb_seq" = 1 + r."tableurdb_seq" % 3`.execute(
        tx,
      );
      await sql`update ${sql.table(t.physical)} r set ${sql.ref(parent)} = p."id" from ${sql.table(t.physical)} p where p."tableurdb_seq" = r."tableurdb_seq" - 1 and r."tableurdb_seq" % 10 = 0`.execute(
        tx,
      );
      await sql`insert into ${sql.table(junction)} ("left_id", "right_id") select r."id", b."id" from ${sql.table(t.physical)} r join ${sql.table(t.physical)} b on b."tableurdb_seq" in (r."tableurdb_seq" + 1, r."tableurdb_seq" + 2)`.execute(
        tx,
      );
      // Holes in the numbers, and rows put in another order by hand.
      await sql`delete from ${sql.table(t.physical)} where "tableurdb_seq" in (7, 1500, 2499)`.execute(
        tx,
      );
      await sql`update ${sql.table(t.physical)} set "tableurdb_position" = -1.5 where "tableurdb_seq" = 2000`.execute(
        tx,
      );
    });
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("brings every row back with its number, place, and links, through an upload", async () => {
    const written = await snapshotOf(db, files, baseId, { withData: true });
    try {
      // The three teams, and every task but the three removed.
      expect(written.rows).toBe(3 + TASKS - 3);
      const counts = Object.fromEntries(
        written.snapshot.tables.map((table) => [table.name, table.rowCount]),
      );
      expect(counts).toEqual({ Teams: 3, Tasks: TASKS - 3 });
      if (written.packed.kind !== "zip") throw new Error("not an archive");
      const staged = await stageSnapshotFile(db, files, {
        userId: owner,
        path: written.packed.path,
        size: written.packed.size,
        filename: written.packed.filename,
        maxRows: IMPORT_ROWS,
      });
      const opened = await openStagedSnapshot(
        db,
        files,
        staged.snapshotId,
        owner,
        IMPORT_ROWS,
      );
      const seen: number[] = [];
      const imported = await importBaseSnapshot(
        db,
        files,
        owner,
        opened.snapshot,
        {
          name: "Projets (restored)",
          readFile: opened.readFile,
          readLines: opened.readLines,
          maxRows: 1_000_000,
          onProgress: async (done) => {
            seen.push(done);
          },
        },
      ).finally(opened.close);
      // Progress only moves forward, and reaches its end.
      expect(seen).toEqual([...seen].sort((a, b) => a - b));

      const before = await contentOf(baseId);
      const after = await contentOf(imported.baseId);
      expect(after).toHaveLength(TASKS - 3);
      expect(after).toEqual(before);
      expect(after[0]).toMatchObject({ seq: "2000", title: "Task 2000" });
      const blocked = after.find((row) => row.seq === "10");
      expect(blocked).toMatchObject({
        team: "Green",
        parent: "Task 0009",
        blocks: ["Task 0011", "Task 0012"],
      });

      // A task added to the copy takes a number and a place after the
      // ones it kept.
      const { tasks } = await tablesOf(imported.baseId);
      const t = await storage(tasks);
      await insertRows(
        db,
        t.engine,
        {
          userId: owner,
          tableId: tasks,
          physicalName: t.physical,
          baseId: imported.baseId,
          reason: null,
          source: "test",
        },
        [{ title: "Added later" }],
      );
      const last = (await contentOf(imported.baseId)).at(-1);
      expect(last?.title).toBe("Added later");
      expect(Number(last?.seq)).toBeGreaterThan(TASKS);
    } finally {
      await written.close();
    }
  }, 120_000);

  it("takes from a line no more rows than its link holds, and none it cannot name", async () => {
    const written = await snapshotOf(db, files, baseId, { withData: true });
    // Task 10's line, as a file anyone may send could write it: two teams
    // for a link that holds one, and among the tasks it blocks, numbers
    // that are not numbers, or are not a row's.
    async function* told(key: string): AsyncGenerator<SnapshotLine> {
      for await (const line of written.readLines(key)) {
        yield line.__seq === "10" && "team" in line
          ? {
              ...line,
              team: ["3", "1"],
              blocks: ["11", "x", 12, "0", "-13", "1".repeat(20), "13"],
            }
          : line;
      }
    }
    try {
      const imported = await importBaseSnapshot(
        db,
        files,
        owner,
        written.snapshot,
        { readLines: told, maxRows: 1_000_000 },
      );
      const after = await contentOf(imported.baseId);
      expect(after.find((row) => row.seq === "10")).toMatchObject({
        team: "Blue",
        blocks: ["Task 0011", "Task 0013"],
      });
      // The other tasks as they were.
      const before = await contentOf(baseId);
      expect(after.filter((row) => row.seq !== "10")).toEqual(
        before.filter((row) => row.seq !== "10"),
      );
    } finally {
      await written.close();
    }
  }, 120_000);

  it("writes rows of long texts a few at a time, and refuses to copy one too large to read back", async () => {
    const base = (await insertBase(db, owner, { name: "Letters" })).id;
    const names = Array.from({ length: 75 }, (_, n) => `text_${String(n)}`);
    const letters = (
      await insertTable(db, owner, {
        baseId: base,
        name: "Letters",
        columns: names.map((name) => ({
          name,
          label: name,
          fieldType: "long_text",
        })),
      })
    ).id;
    const t = await storage(letters);
    // A row whose every text is as long as a field holds.
    const write = (letter: string, count: number) =>
      withAudit(db, { userId: owner, tableId: letters }, (tx) =>
        sql`insert into ${sql.table(t.physical)} (${sql.join(names.map((name) => sql.ref(name)))}) select ${sql.join(names.map(() => sql`repeat(${sql.lit(letter)}, 20000)`))} from generate_series(1, ${sql.lit(count)})`.execute(
          tx,
        ),
      );
    await write("x", 10);
    const written = await snapshotOf(db, files, base, { withData: true });
    try {
      const done: number[] = [];
      const imported = await importBaseSnapshot(
        db,
        files,
        owner,
        written.snapshot,
        {
          readLines: written.readLines,
          maxRows: 1_000_000,
          onProgress: async (at) => {
            done.push(at);
          },
        },
      );
      const { id } = await db
        .selectFrom("dataTables")
        .select("id")
        .where("baseId", "=", imported.baseId)
        .executeTakeFirstOrThrow();
      const copy = await storage(id);
      const held = await sql<{
        rows: number;
        length: number;
      }>`select count(*)::int as "rows", min(length(${sql.ref(names.at(-1) ?? "")}))::int as "length" from ${sql.table(copy.physical)}`.execute(
        db,
      );
      expect(held.rows).toEqual([{ rows: 10, length: 20_000 }]);
      // Six rows of 1.5 million letters are past what a batch weighs.
      const steps = done.map((at, index) => at - (done[index - 1] ?? 0));
      expect(steps).toContain(6);
      expect(steps).toContain(4);
      expect(steps).not.toContain(10);
    } finally {
      await written.close();
    }
    await write("\u6f22", 1);
    await expect(
      snapshotOf(db, files, base, { withData: true }),
    ).rejects.toThrow("A row is too large for a base file: Letters");
  }, 120_000);

  it("brings back every link of a row, past what one call or one statement writes", async () => {
    const base = (await insertBase(db, owner, { name: "Crowd" })).id;
    const tasks = (
      await insertTable(db, owner, {
        baseId: base,
        name: "Tasks",
        columns: [{ name: "title", label: "Title", fieldType: "text" }],
      })
    ).id;
    await addRelation(db, owner, {
      tableId: tasks,
      name: "blocks",
      label: "Blocks",
      kind: "many_to_many",
      targetTableId: tasks,
    });
    const t = await storage(tasks);
    const junction = t.relation("blocks").junction ?? "";
    const ROWS = 5_200;
    await withAudit(db, { userId: owner, tableId: tasks }, async (tx) => {
      await sql`insert into ${sql.table(t.physical)} ("title") select 'Task ' || n from generate_series(1, ${sql.lit(ROWS)}) n`.execute(
        tx,
      );
      // Row 1 leads to all of them, row 2 to 501, row 3 to 2.
      await sql`insert into ${sql.table(junction)} ("left_id", "right_id") select r."id", b."id" from ${sql.table(t.physical)} r join ${sql.table(t.physical)} b on b."tableurdb_seq" <= case r."tableurdb_seq" when 1 then ${sql.lit(ROWS)} when 2 then 501 else 2 end where r."tableurdb_seq" <= 3`.execute(
        tx,
      );
    });
    const links = async (tableId: string) => {
      const s = await storage(tableId);
      const held = await sql<{
        seq: string;
        count: number;
        far: string;
      }>`select r."tableurdb_seq"::text as "seq", count(*)::int as "count", max(b."tableurdb_seq")::text as "far" from ${sql.table(s.relation("blocks").junction ?? "")} j join ${sql.table(s.physical)} r on r."id" = j."left_id" join ${sql.table(s.physical)} b on b."id" = j."right_id" group by r."tableurdb_seq" order by r."tableurdb_seq"`.execute(
        db,
      );
      return held.rows;
    };
    const before = await links(tasks);
    expect(before).toEqual([
      { seq: "1", count: ROWS, far: String(ROWS) },
      { seq: "2", count: 501, far: "501" },
      { seq: "3", count: 2, far: "2" },
    ]);

    const written = await snapshotOf(db, files, base, { withData: true });
    try {
      const imported = await importBaseSnapshot(
        db,
        files,
        owner,
        written.snapshot,
        { readLines: written.readLines, maxRows: 1_000_000 },
      );
      const copy = await db
        .selectFrom("dataTables")
        .select("id")
        .where("baseId", "=", imported.baseId)
        .executeTakeFirstOrThrow();
      expect(await links(copy.id)).toEqual(before);
    } finally {
      await written.close();
    }
  }, 120_000);

  it("refuses a base past the ceiling, both ways, and a file whose counts lie", async () => {
    await expect(
      snapshotOf(db, files, baseId, { withData: true, maxRows: 100 }),
    ).rejects.toThrow("Too many rows for one base file");

    const written = await snapshotOf(db, files, baseId, { withData: true });
    try {
      await expect(
        importBaseSnapshot(db, files, owner, written.snapshot, {
          readLines: written.readLines,
          maxRows: 100,
        }),
      ).rejects.toThrow("Too many rows for one base file");

      const bases = async () =>
        (
          await db
            .selectFrom("bases")
            .select("id")
            .where("deletedAt", "is", null)
            .execute()
        ).length;
      const count = await bases();
      const lying = {
        ...written.snapshot,
        tables: written.snapshot.tables.map((table) =>
          table.name === "Teams" ? { ...table, rowCount: 2 } : table,
        ),
      };
      await expect(
        importBaseSnapshot(db, files, owner, lying, {
          readLines: written.readLines,
          maxRows: 1_000_000,
        }),
      ).rejects.toThrow("Invalid snapshot");
      // The half-made base went with the failure.
      expect(await bases()).toBe(count);
    } finally {
      await written.close();
    }
  }, 120_000);

  it("refuses at its upload, before inflating any entry, a file past the rows an import brings or past what its entries may hold", async () => {
    const written = await snapshotOf(db, files, baseId, { withData: true });
    try {
      if (written.packed.kind !== "zip") throw new Error("not an archive");
      const upload = (path: string, size: number, maxRows: number) =>
        stageSnapshotFile(db, files, {
          userId: owner,
          path,
          size,
          filename: "big.tableurdb.zip",
          maxRows,
        });
      await expect(
        upload(written.packed.path, written.packed.size, 100),
      ).rejects.toThrow("Too many rows for one base file");

      // Entries of one byte, each saying it holds 4 GiB once inflated:
      // one more than the ceiling holds.
      const entries = Math.floor(MAX_SNAPSHOT_INFLATED_BYTES / 0xffffffff) + 1;
      const folder = await mkdtemp(join(tmpdir(), "snapshot-weight-"));
      try {
        const path = join(folder, "heavy.zip");
        const writer = new ZipWriter(path);
        for (let index = 1; index <= entries; index += 1) {
          await writer.addBuffer(`files/${String(index)}`, Buffer.from("x"));
        }
        await writer.finish();
        const bytes = await readFile(path);
        for (
          let at = bytes.indexOf(CENTRAL);
          at >= 0;
          at = bytes.indexOf(CENTRAL, at + 4)
        ) {
          bytes.writeUInt32LE(0xffffffff, at + 24);
        }
        await writeFile(path, bytes);
        await expect(
          upload(path, bytes.length, IMPORT_ROWS),
        ).rejects.toMatchObject({ code: "too_large_snapshot" });
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    } finally {
      await written.close();
    }
  }, 120_000);

  it("refuses a table's lines past the count it declares as the first of them comes", async () => {
    const written = await snapshotOf(db, files, baseId, { withData: true });
    const folder = await mkdtemp(join(tmpdir(), "snapshot-count-"));
    try {
      if (written.packed.kind !== "zip") throw new Error("not an archive");
      const reader = await ZipReader.open(written.packed.path, {
        maxEntries: 1_000,
      });
      const path = join(folder, "one-task.zip");
      const writer = new ZipWriter(path);
      for (const name of reader.entries.keys()) {
        let bytes =
          (await reader.read(name, 64 * 1024 * 1024)) ?? Buffer.alloc(0);
        if (name === "snapshot.json") {
          const doc = JSON.parse(bytes.toString("utf8")) as {
            tables: { name: string; rowCount: number }[];
          };
          for (const table of doc.tables) {
            if (table.name === "Tasks") table.rowCount = 1;
          }
          bytes = Buffer.from(JSON.stringify(doc), "utf8");
        }
        await writer.addBuffer(name, bytes);
      }
      const size = await writer.finish();
      const staged = await stageSnapshotFile(db, files, {
        userId: owner,
        path,
        size,
        filename: "one-task.tableurdb.zip",
        maxRows: IMPORT_ROWS,
      });
      const opened = await openStagedSnapshot(
        db,
        files,
        staged.snapshotId,
        owner,
        IMPORT_ROWS,
      );
      try {
        // Its thousands of lines are not read through to find it out.
        let looks = 0;
        await expect(
          opened.verify(async () => {
            looks += 1;
          }),
        ).rejects.toMatchObject({ code: "invalid_snapshot" });
        expect(looks).toBe(0);
      } finally {
        await opened.close();
      }
    } finally {
      await rm(folder, { recursive: true, force: true });
      await written.close();
    }
  }, 120_000);

  it("reads every table at one instant, whatever is written meanwhile", async () => {
    const { tasks } = await tablesOf(baseId);
    const t = await storage(tasks);
    const folder = await mkdtemp(join(tmpdir(), "tableurdb-instant-"));
    let added: string[] = [];
    try {
      const written = await writeBaseSnapshot(db, files, baseId, {
        withData: true,
        folder,
        maxRows: 1_000_000,
        // Once the snapshot has begun, before the tasks are read.
        onProgress: async () => {
          if (added.length > 0) return;
          added = await insertRows(
            db,
            t.engine,
            {
              userId: owner,
              tableId: tasks,
              physicalName: t.physical,
              baseId,
              reason: null,
              source: "test",
            },
            [{ title: "Written meanwhile" }],
          );
        },
      });
      expect(added).toHaveLength(1);
      expect(written.rows).toBe(3 + TASKS - 3);
    } finally {
      await withAudit(db, { userId: owner, tableId: tasks }, (tx) =>
        sql`delete from ${sql.table(t.physical)} where "title" = 'Written meanwhile'`.execute(
          tx,
        ),
      );
      await rm(folder, { recursive: true, force: true });
    }
  });
});
