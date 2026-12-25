/**
 * An import that only adds rows to a client's table is taken up where it
 * stood (ADR 0236), on a real client database and a staged file. No note
 * is written in the client's transaction: the runner notes each one as it
 * is about to commit, then the lines once it has, and the trail of that
 * transaction's writes settles what stopped between the two. What stopped
 * as it committed is not tried again, and names its lines.
 */
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AppError } from "@tableurdb/core";
import type { JobRow } from "@tableurdb/db";
import { sql } from "kysely";
import pg from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from "vitest";
import { stageImport } from "./data/import-staging.js";
import { DiskStore } from "./files/index.js";
import { jobRunners } from "./job-runners.js";
import { JobCancelled, jobCanRetry, JobStoppedAfter } from "./jobs.js";
import { unnoted } from "./jobs.test-helpers.js";
import {
  clientSource,
  type ClientSource,
} from "./sources/client-source.test-helpers.js";

const LINES = 1_200;
/** The file's lines, the first under its header; `B-950` is refused. */
const titles = Array.from(
  { length: LINES },
  (_, index) => `B-${String(index + 1)}`,
);

type Noted = {
  resumable: boolean;
  lines?: { line: number; inserted: number; failed: number };
  writing?: { from: number; lines: { line: number }; writes: string[] };
};

describe("an import into a client's table taken up where it stood", () => {
  let source: ClientSource;
  let files: DiskStore;
  let runners: ReturnType<typeof jobRunners>;
  /** TableurDB's database as its owner: what a test stops the run with. */
  let owner: pg.Client;
  let folder = "";

  async function importOf(name: string): Promise<JobRow> {
    const path = join(folder, `${name}.csv`);
    const text = `${[
      "Title,N",
      ...titles.map((title, index) => `${title},${String(index + 1)}`),
    ].join("\n")}\n`;
    await writeFile(path, text);
    const importId = await stageImport(source.db, files, {
      userId: source.actor,
      filename: `${name}.csv`,
      path,
      size: Buffer.byteLength(text),
      shape: {
        format: "csv",
        headers: ["Title", "N"],
        delimiter: ",",
        headerLine: 1,
        total: LINES,
      },
    });
    return source.db
      .insertInto("jobs")
      .values({
        kind: "import",
        userId: source.actor,
        tableId: source.tableId,
        status: "running",
        attempts: 1,
        input: {
          importId,
          tableId: source.tableId,
          mapping: [
            { source: 0, column: source.field("title") },
            { source: 1, column: source.field("n") },
          ],
          addOptions: false,
        },
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  const jobNow = (job: JobRow) =>
    source.db
      .selectFrom("jobs")
      .selectAll()
      .where("id", "=", job.id)
      .executeTakeFirstOrThrow();
  const noted = async (job: JobRow) => (await jobNow(job)).checkpoint as Noted;
  /** Runs it; `after` is called once so many lines are read. */
  const run = (job: JobRow, after?: (done: number) => Promise<void>) =>
    runners
      .import({
        job,
        making: unnoted,
        progress: async (done) => {
          await after?.(done);
        },
      })
      .then(
        (outcome) => outcome.result as Record<string, unknown>,
        (error: unknown) => {
          const failure =
            error instanceof JobStoppedAfter ? error.failure : error;
          return failure as { code?: string; detail?: string };
        },
      );
  /** Tried again from the tasks menu, as its next run. */
  const rerun = async (job: JobRow) =>
    run(
      await source.db
        .updateTable("jobs")
        .set((eb) => ({ status: "running", attempts: eb("attempts", "+", 1) }))
        .where("id", "=", job.id)
        .returningAll()
        .executeTakeFirstOrThrow(),
    );
  const kept = async () =>
    (
      await source.client.query<{ title: string }>("select title from books")
    ).rows.map((row) => row.title);
  /** Every line of the file but the refused one, each once. */
  const expectWhole = async () => {
    const rows = await kept();
    expect(rows).toHaveLength(LINES - 1);
    expect(new Set(rows).size).toBe(LINES - 1);
  };
  const stopAt = (what: string) =>
    owner.query("insert into test_stops (what) values ($1)", [what]);

  beforeAll(async () => {
    source = await clientSource({
      name: "import_client",
      table: "books",
      tables: (role) => [
        "create table books (id bigint generated always as identity primary key, title text not null check (title <> 'B-950'), n integer)",
        `grant select, insert on books to ${role}`,
      ],
      writes: { update: false, insert: true, delete: false },
    });
    folder = await mkdtemp(join(tmpdir(), "import-client-retry-"));
    files = new DiskStore(join(folder, "store"));
    runners = jobRunners({
      db: source.db,
      bus: { publish: async () => undefined } as never,
      files,
      log: () => undefined,
    });
    const name =
      (
        await sql<{ name: string }>`select current_database() as name`.execute(
          source.db,
        )
      ).rows[0]?.name ?? "";
    owner = new pg.Client({
      connectionString: Object.assign(new URL(inject("adminUrl")), {
        pathname: `/${name}`,
      }).href,
    });
    await owner.connect();
    // A note or a step of the trail refused on a test's word: an instance
    // that stops between two of them.
    await owner.query(`
      create table public.test_stops (what text primary key);
      grant select on public.test_stops to public;
      create function test_stop_note() returns trigger language plpgsql as $$
      begin
        if exists (select 1 from public.test_stops where what = 'lines:' || (new.checkpoint -> 'lines' ->> 'line'))
           and new.checkpoint -> 'writing' is null then
          raise exception 'the instance stopped before this note';
        end if;
        if exists (select 1 from public.test_stops where what = 'writing:' || (new.checkpoint -> 'writing' -> 'lines' ->> 'line')) then
          raise exception 'the note of a transaction failed';
        end if;
        return new;
      end $$;
      create trigger test_stop_note before update of checkpoint on jobs
        for each row execute function test_stop_note();
      create function test_stop_step() returns trigger language plpgsql as $$
      begin
        if new.step = 'applied' and exists (select 1 from public.test_stops where what = 'applied') then
          raise exception 'the instance stopped before this step';
        end if;
        return new;
      end $$;
      create trigger test_stop_step before insert on external_write_steps
        for each row execute function test_stop_step();
    `);
  }, 120_000);

  beforeEach(async () => {
    await owner.query("delete from test_stops");
    await source.client.query("truncate books");
  });

  afterAll(async () => {
    await owner.end();
    await source.close();
  });

  it("goes on after the lines it kept, each line once and its refusals once", async () => {
    const job = await importOf("added");
    const stopped = await run(job, async (done) => {
      if (done >= 1_000) throw new Error("the instance stopped");
    });
    expect(stopped).toBeInstanceOf(Error);
    // Two batches are in, less the line the client's table refuses.
    expect(await kept()).toHaveLength(999);
    const after = await noted(job);
    expect(after).toMatchObject({
      resumable: true,
      lines: { line: 1_001, inserted: 999, failed: 1 },
    });
    expect(after.writing).toBeUndefined();
    expect(jobCanRetry({ ...(await jobNow(job)), status: "failed" })).toBe(
      true,
    );

    const result = await rerun(job);
    expect(result).toMatchObject({ inserted: LINES - 1, failed: 1 });
    expect(result).toMatchObject({ errors: [{ line: 951 }] });
    await expectWhole();
  });

  it("takes its rows back when its note is refused, and writes them once", async () => {
    const job = await importOf("lost");
    // Another run has the job once the first batch is in.
    const stopped = await run(job, async (done) => {
      if (done !== 500) return;
      await source.db
        .updateTable("jobs")
        .set((eb) => ({ attempts: eb("attempts", "+", 1) }))
        .where("id", "=", job.id)
        .execute();
    });
    // The stop is the task's own, not a refusal of the client's database.
    expect(stopped).toBeInstanceOf(JobCancelled);
    // Not one row of the second batch: its first transaction went back.
    expect(await kept()).toHaveLength(500);
    expect(await noted(job)).toMatchObject({
      resumable: true,
      lines: { line: 501, inserted: 500 },
    });

    const result = await run(await jobNow(job));
    expect(result).toMatchObject({ inserted: LINES - 1, failed: 1 });
    await expectWhole();
  });

  it("stops on a note that fails, as a failure of the instance and of no line", async () => {
    const job = await importOf("failed");
    await stopAt("writing:101");
    const stopped = await run(job);
    // Not a refusal of the client's database, which would be read as its
    // row's and leave the others to be written.
    expect(stopped).not.toBeInstanceOf(AppError);
    expect(stopped).toMatchObject({ code: "P0001" });
    expect(await kept()).toHaveLength(0);
    expect((await noted(job)).lines).toBeUndefined();

    await owner.query("delete from test_stops");
    const result = await rerun(job);
    expect(result).toMatchObject({ inserted: LINES - 1, failed: 1 });
    await expectWhole();
  });

  it("takes as kept a transaction its trail says applied, the note of it lost", async () => {
    const job = await importOf("applied");
    await stopAt("lines:101");
    const stopped = await run(job);
    expect(stopped).toBeInstanceOf(Error);
    expect(await kept()).toHaveLength(100);
    const after = await noted(job);
    // The transaction was noted as it committed, and no line after it.
    expect(after.lines).toBeUndefined();
    expect(after.writing).toMatchObject({ from: 2, lines: { line: 101 } });
    expect(after.writing?.writes).toHaveLength(100);

    await owner.query("delete from test_stops");
    const result = await rerun(job);
    expect(result).toMatchObject({ inserted: LINES - 1, failed: 1 });
    expect((await noted(job)).writing).toBeUndefined();
    await expectWhole();
  });

  it("writes again a transaction its trail says abandoned", async () => {
    const job = await importOf("abandoned");
    await stopAt("applied");
    await run(job);
    const { writing } = await noted(job);
    expect(writing?.writes).toHaveLength(100);
    // As a settling that found the client's database had taken them back.
    await source.client.query("truncate books");
    await source.db
      .insertInto("externalWriteSteps")
      .values(
        (writing?.writes ?? []).map((writeId) => ({
          writeId,
          step: "abandoned",
          detail: null,
        })),
      )
      .execute();

    await owner.query("delete from test_stops");
    const result = await rerun(job);
    expect(result).toMatchObject({ inserted: LINES - 1, failed: 1 });
    await expectWhole();
  });

  it("is not tried again once it stopped as the client committed, and names the lines", async () => {
    const job = await importOf("unsure");
    await stopAt("applied");
    const stopped = await run(job);
    expect(stopped).toBeInstanceOf(Error);
    // The client's database kept them; nothing here says so.
    expect(await kept()).toHaveLength(100);
    expect(await noted(job)).toMatchObject({
      resumable: true,
      writing: { from: 2, lines: { line: 101, inserted: 100 } },
    });

    await owner.query("delete from test_stops");
    const refused = await rerun(job);
    expect(refused).toMatchObject({
      code: "import_lines_unsure",
      detail: "2–101",
    });
    expect(await kept()).toHaveLength(100);
    expect((await noted(job)).resumable).toBe(false);
    expect(jobCanRetry({ ...(await jobNow(job)), status: "failed" })).toBe(
      false,
    );
  });

  it("settles nothing for writes of the trail that are not its own", async () => {
    const job = await importOf("foreign");
    // A note that names writes the trail does not hold says nothing.
    await source.db
      .updateTable("jobs")
      .set({
        checkpoint: {
          resumable: true,
          writing: {
            from: 2,
            lines: {
              line: 101,
              inserted: 100,
              failed: 0,
              emptyFormulas: 0,
              errors: [],
            },
            writes: [randomUUID()],
          },
        },
      })
      .where("id", "=", job.id)
      .execute();
    expect(await run(await jobNow(job))).toMatchObject({
      code: "import_lines_unsure",
    });
    expect(await kept()).toHaveLength(0);
  });
});
