/**
 * The lines an import refused, from the job that keeps them to the route
 * that gives them back, on a real database and staged files: whole, in the
 * file's order, to whoever imported them and to nobody else, for as long
 * as an export is kept.
 */
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import { EVENT_COLUMNS, type ImportFormat } from "@tableurdb/core";
import type { Database, JobRow } from "@tableurdb/db";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiToken } from "./auth/tokens.js";
import { withAudit } from "./data/audit-context.js";
import { stageImport } from "./data/import-staging.js";
import { insertBase, insertTable } from "./data/schema-ops.js";
import { registerDataTransferRoutes } from "./data-transfer.js";
import { DiskStore } from "./files/index.js";
import { jobRunners } from "./job-runners.js";
import { JobStoppedAfter, runQueuedJob } from "./jobs.js";
import { unnoted } from "./jobs.test-helpers.js";
import { createTestDatabase } from "./test-database.js";
import { uploadSlots } from "./upload-slots.js";

const suffix = randomBytes(6).toString("hex");
type Kept = {
  headers: string[];
  lines: Array<{ line: number; cells: string[]; refusals: unknown[] }>;
};

describe("the lines an import refused", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let folder = "";
  let files: DiskStore;
  let app: FastifyInstance;
  let runners: ReturnType<typeof jobRunners>;
  let owner = "";
  let baseId = "";
  const author = { id: "", token: "" };
  const other = { id: "", token: "" };
  const bus = { publish: async () => undefined } as never;

  async function person(name: string, into: typeof author) {
    into.id = (
      await db
        .insertInto("users")
        .values({ email: `${name}-${suffix}@example.org`, displayName: name })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    await setRole(into.id, "editor");
    into.token = (await createApiToken(db, into.id, "import")).token;
  }

  const setRole = (userId: string, role: "editor" | "viewer") =>
    withAudit(db, { userId: owner, source: "web" }, async (tx) => {
      await tx
        .deleteFrom("attributions")
        .where("userId", "=", userId)
        .execute();
      await tx
        .insertInto("attributions")
        .values({ userId, role, scope: "base", scopeId: baseId })
        .execute();
    });

  /** The author's import of a file into a table of its own, not yet run. */
  async function importOf(
    name: string,
    {
      format,
      text,
      headers,
      total,
      sources,
    }: {
      format: ImportFormat;
      text: string;
      headers: string[];
      total: number;
      sources: number[];
    },
  ): Promise<JobRow> {
    const table = await insertTable(db, owner, {
      baseId,
      name,
      columns: [
        { name: "title", label: "Title", fieldType: "text", unique: true },
        {
          name: "n",
          label: "N",
          fieldType: format === "ics" ? "datetime" : "number",
        },
      ],
    });
    const path = join(folder, name);
    await writeFile(path, text);
    const importId = await stageImport(db, files, {
      userId: author.id,
      filename: `${name}.${format}`,
      path,
      size: Buffer.byteLength(text),
      shape: {
        format,
        headers,
        headerLine: 1,
        total,
        ...(format === "ics" ? { until: "2028-12-26" } : { delimiter: "," }),
      },
    });
    return db
      .insertInto("jobs")
      .values({
        kind: "import",
        userId: author.id,
        baseId,
        tableId: table.id,
        input: {
          importId,
          tableId: table.id,
          mapping: sources.map((source, at) => ({
            source,
            column: at === 0 ? "title" : "n",
          })),
          addOptions: false,
        },
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }
  const csvOf = (name: string, lines: string[]) =>
    importOf(name, {
      format: "csv",
      text: `Title,N\n${lines.join("\n")}\n`,
      headers: ["Title", "N"],
      total: lines.length,
      sources: [0, 1],
    });

  const stored = (id: string) =>
    db
      .selectFrom("jobs")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();

  async function ran({ id }: JobRow): Promise<JobRow> {
    await runQueuedJob(
      { db, bus, files, log: () => undefined },
      id,
      runners,
      new AbortController().signal,
    );
    return stored(id);
  }

  const asked = (jobId: string, { token } = author) =>
    app.inject({
      url: `/api/jobs/${jobId}/file`,
      headers: { authorization: `Bearer ${token}` },
    });

  beforeAll(async () => {
    const created = await createTestDatabase("import_refused");
    db = created.db;
    close = created.close;
    folder = await mkdtemp(join(tmpdir(), "import-refused-"));
    files = new DiskStore(join(folder, "files"));
    owner = (
      await db
        .insertInto("users")
        .values({ email: `owner-${suffix}@example.org`, displayName: "Olive" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    baseId = (await insertBase(db, owner, { name: "Library" })).id;
    await person("author", author);
    await person("other", other);
    runners = jobRunners({ db, bus, files, log: () => undefined });
    app = Fastify();
    await app.register(cookie);
    await app.register(multipart);
    registerDataTransferRoutes(app, {
      db,
      bus,
      files,
      uploads: uploadSlots(4),
    });
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await close?.();
    await rm(folder, { recursive: true, force: true });
  });

  it("come back whole to who imported them, and to nobody else", async () => {
    const job = await ran(
      await csvOf("Books", ["Emma,1", "Emma,2", "Dune,many", "Ulysses,3"]),
    );
    expect(job).toMatchObject({
      status: "done",
      result: {
        inserted: 2,
        failed: 2,
        refused: { lines: 2, filename: "Books.csv" },
      },
    });
    const reply = await asked(job.id);
    expect(reply.statusCode).toBe(200);
    expect(reply.headers["cache-control"]).toBe("no-store");
    expect(reply.headers["content-type"]).toContain("application/json");
    expect(reply.json()).toEqual({
      headers: ["Title", "N"],
      lines: [
        {
          line: 3,
          cells: ["Emma", "2"],
          refusals: [
            { column: "Title", code: "value_duplicate", detail: "Title" },
          ],
        },
        { line: 4, cells: ["Dune", "many"], refusals: [{ column: "N" }] },
      ],
    });
    expect((await asked(job.id, other)).statusCode).toBe(404);
    expect((await app.inject(`/api/jobs/${job.id}/file`)).statusCode).toBe(401);

    // One who may no longer import has it no more, nor anyone past its hour.
    await setRole(author.id, "viewer");
    expect((await asked(job.id)).statusCode).toBe(404);
    await setRole(author.id, "editor");
    expect((await asked(job.id)).statusCode).toBe(200);
    await db
      .updateTable("jobs")
      .set({ fileExpiresAt: new Date(Date.now() - 1_000) })
      .where("id", "=", job.id)
      .execute();
    expect((await asked(job.id)).statusCode).toBe(404);
  });

  it("make no file when every line is in", async () => {
    const job = await ran(await csvOf("Whole", ["Emma,1"]));
    expect(job).toMatchObject({ status: "done", fileKey: null });
    expect(job.result).not.toHaveProperty("refused");
    expect((await asked(job.id)).statusCode).toBe(404);
  });

  it("hold those of the attempt that stopped before", async () => {
    const lines = Array.from({ length: 1_200 }, (_, index) =>
      index === 3 || index === 1_100
        ? `B-${String(index)},many`
        : `B-${String(index)},1`,
    );
    const { id } = await csvOf("Stopped", lines);
    const job = await db
      .updateTable("jobs")
      .set({ status: "running", attempts: 1 })
      .where("id", "=", id)
      .returningAll()
      .executeTakeFirstOrThrow();
    const stopped = await runners
      .import({
        job,
        making: unnoted,
        progress: async (done) => {
          if (done >= 1_000) throw new Error("the instance stopped");
        },
      })
      .catch((error: unknown) => error);
    expect(stopped).toBeInstanceOf(JobStoppedAfter);

    await db
      .updateTable("jobs")
      .set({ status: "queued" })
      .where("id", "=", id)
      .execute();
    const done = await ran(job);
    expect(done).toMatchObject({
      status: "done",
      result: { inserted: 1_198, failed: 2, refused: { lines: 2 } },
    });
    const { lines: kept } = (await asked(job.id)).json<Kept>();
    expect(kept.map(({ line, cells }) => [line, cells[0]])).toEqual([
      [5, "B-3"],
      [1_102, "B-1100"],
    ]);
  });

  it("name an event by its title, and say once why it has no date", async () => {
    const event = (...lines: string[]) =>
      ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
    const text = [
      "BEGIN:VCALENDAR",
      event("UID:a", "SUMMARY:Council", "DTSTART:20270105T090000Z"),
      event("UID:b", "SUMMARY:One day"),
      event("UID:c", "DTSTART:20270230T090000Z"),
      event(
        "UID:d",
        "SUMMARY:Weekly",
        "DTSTART:20270105T090000Z",
        "RRULE:FREQ=YEARLY;BYWEEKNO=53;BYDAY=MO",
      ),
      "END:VCALENDAR",
    ].join("\r\n");
    const headers = [...EVENT_COLUMNS];
    const job = await ran(
      await importOf("Agenda", {
        format: "ics",
        text,
        headers,
        total: 4,
        sources: [headers.indexOf("title"), headers.indexOf("start")],
      }),
    );
    expect(job.result).toMatchObject({
      inserted: 1,
      failed: 3,
      errors: [
        { line: 3, column: "title", value: "One day" },
        { line: 4, column: "identifier", value: "c" },
        { line: 5, column: "title", value: "Weekly" },
      ],
    });
    const { lines } = (await asked(job.id)).json<Kept>();
    expect(lines.map(({ refusals }) => refusals)).toEqual([
      [{ column: "title", code: "event_without_date" }],
      [{ column: "identifier", code: "event_date_wrong" }],
      [{ column: "title", code: "event_rule_unread" }],
    ]);
  });

  it("are none of an event whose dates are not asked for", async () => {
    const text = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:b",
      "SUMMARY:One day",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const headers = [...EVENT_COLUMNS];
    const job = await ran(
      await importOf("Titles", {
        format: "ics",
        text,
        headers,
        total: 1,
        sources: [headers.indexOf("title")],
      }),
    );
    expect(job.result).toMatchObject({ inserted: 1, failed: 0 });
  });
});
