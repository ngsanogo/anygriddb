/**
 * An import taken up where it stopped (ADR 0149), against a real
 * database: an import that only adds rows notes, in the transaction of
 * each batch, the lines it kept; a batch that fails takes its note with
 * it; taken up from that note, every line of the file is written once,
 * and the report counts each refused line once.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test-database.js";
import type { AuditTx } from "./audit-context.js";
import type { TableRow } from "./engine.js";
import { importIntoTable } from "./import-commit.js";
import { type ImportCheckpoint } from "./import-report.js";
import { rowsSource } from "./import-request.js";
import { insertBase, insertTable } from "./schema-ops.js";

const suffix = randomBytes(6).toString("hex");
const LINES = 1_600;
/** Every 300th line holds no number: refused, and reported. */
const rows = Array.from({ length: LINES }, (_, index) => {
  const at = index + 1;
  return [`B-${String(at)}`, at % 300 === 0 ? "none" : String(at)];
});
const refused = rows.flatMap((_, index) =>
  (index + 1) % 300 === 0 ? [index + 2] : [],
);

describe("an import taken up where it stopped", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let owner = "";
  let table: TableRow;
  let baseId = "";
  let jobId = "";

  const run = (options: {
    table?: TableRow;
    source?: ReturnType<typeof rowsSource>;
    resume?: ImportCheckpoint;
    checkpoint: (
      tx: AuditTx | Database,
      state: ImportCheckpoint,
    ) => Promise<void>;
  }) =>
    importIntoTable(db, {
      userId: owner,
      table,
      source: rowsSource(["Title", "N"], rows),
      mapping: [
        { source: 0, column: "title" },
        { source: 1, column: "n" },
      ],
      addOptions: false,
      canManage: true,
      eventKey: `import:resume-${suffix}`,
      ...options,
    });
  /** What the runner does: the note in the batch's own transaction. */
  const note = async (tx: AuditTx | Database, lines: ImportCheckpoint) => {
    await tx
      .updateTable("jobs")
      .set({ checkpoint: { resumable: true, lines } })
      .where("id", "=", jobId)
      .execute();
  };
  const noted = async () => {
    const job = await db
      .selectFrom("jobs")
      .select("checkpoint")
      .where("id", "=", jobId)
      .executeTakeFirstOrThrow();
    return (job.checkpoint as { lines: ImportCheckpoint }).lines;
  };
  const titles = async (from = table) =>
    (
      await sql<{ title: string }>`select title from ${sql.table(
        from.physicalName,
      )}`.execute(db)
    ).rows.map((row) => row.title);
  const books = async (name: string, unique: boolean) => {
    const { id } = await insertTable(db, owner, {
      baseId,
      name,
      columns: [
        { name: "title", label: "Title", fieldType: "text", unique },
        { name: "n", label: "N", fieldType: "number" },
      ],
    });
    return db
      .selectFrom("dataTables")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
  };

  beforeAll(async () => {
    const created = await createTestDatabase("import_resume");
    db = created.db;
    close = created.close;
    owner = (
      await db
        .insertInto("users")
        .values({ email: `owner-${suffix}@example.org`, displayName: "Olive" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    baseId = (await insertBase(db, owner, { name: "Library" })).id;
    table = await books("Books", false);
    jobId = (
      await db
        .insertInto("jobs")
        .values({ kind: "import", userId: owner, input: {}, status: "running" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("notes the lines it kept in each batch's transaction, and goes on from there", async () => {
    // The third batch's transaction fails once its rows and its note are
    // written: neither is kept.
    let batches = 0;
    await expect(
      run({
        checkpoint: async (tx, state) => {
          await note(tx, state);
          batches += 1;
          if (batches === 3) throw new Error("the instance stopped");
        },
      }),
    ).rejects.toThrow("the instance stopped");
    const stood = await noted();
    // Two batches of 500 lines, the first data line being line 2.
    expect(stood.line).toBe(1_001);
    expect(stood.failed).toBe(3);
    expect(stood.errors.map((error) => error.line)).toEqual([301, 601, 901]);
    expect(stood.inserted).toBe(997);
    expect(await titles()).toHaveLength(997);

    // Taken up there: each line once, each refusal counted once.
    const result = await run({ resume: stood, checkpoint: note });
    const kept = await titles();
    expect(kept).toHaveLength(LINES - refused.length);
    expect(new Set(kept).size).toBe(kept.length);
    expect(result.inserted).toBe(LINES - refused.length);
    expect(result.failed).toBe(refused.length);
    expect(result.errors.map((error) => error.line)).toEqual(refused);
    expect((await noted()).line).toBe(LINES + 1);
  });

  it("goes on from the part it kept of a batch a value already taken refused", async () => {
    const once = await books("Books kept once", true);
    // Lines 12 and 622 give a title an earlier line gave.
    const taken = [12, 622];
    const lines = Array.from({ length: 1_000 }, (_, index) => [
      taken.includes(index + 2) ? "B-1" : `B-${String(index + 1)}`,
      "1",
    ]);
    const source = rowsSource(["Title", "N"], lines);
    // It stops in the second batch, once a part of it is kept.
    await expect(
      run({
        table: once,
        source,
        checkpoint: async (tx, state) => {
          await note(tx, state);
          if (state.line > 800) throw new Error("the instance stopped");
        },
      }),
    ).rejects.toThrow("the instance stopped");
    const stood = await noted();
    expect(stood.line).toBeGreaterThan(622);
    expect(stood.line).toBeLessThan(1_001);
    expect(stood.errors.map((error) => error.line)).toEqual(taken);
    expect(await titles(once)).toHaveLength(stood.inserted);

    const result = await run({
      table: once,
      source: rowsSource(["Title", "N"], lines),
      resume: stood,
      checkpoint: note,
    });
    expect(result).toMatchObject({ inserted: 998, failed: 2 });
    expect(result.errors).toMatchObject(
      taken.map((line) => ({
        line,
        column: "Title",
        code: "value_duplicate",
      })),
    );
    const kept = await titles(once);
    expect(kept).toHaveLength(998);
    expect(new Set(kept).size).toBe(998);
  });
});
