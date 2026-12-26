import { execFile, fork } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { madeNames } from "@tableurdb/core";
import { build } from "esbuild";
import ExcelJS from "exceljs";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { IMPORT_LIMITS, type SheetRow } from "./import-file.js";
import { onDisk } from "./import-file.test-helpers.js";
import {
  PARSE_LIMITS,
  READ_PLACES,
  ReadPlaces,
  readerArgs,
  readImportFileIsolated,
  readerReply,
  scanImportFileIsolated,
} from "./import-isolated.js";
import {
  assertZipFileWithinLimits,
  assertZipWithinLimits,
} from "./zip-limits.js";

async function workbook(rows: string[][]): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Sheet");
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await book.xlsx.writeBuffer());
}

/** Rewrites every declared size in a zip's central directory. */
function declareSize(zip: Buffer, size: number): Buffer {
  const copy = Buffer.from(zip);
  for (let offset = 0; offset + 46 <= copy.length; offset += 1) {
    if (copy.readUInt32LE(offset) === 0x02014b50) {
      copy.writeUInt32LE(size, offset + 24);
    }
  }
  return copy;
}

/**
 * Most of these start a process: a fifth of a second on one machine, five
 * on a hosted runner that plays every package's tests at once. A reader
 * that does not end still fails, its own time being longer.
 */
vi.setConfig({ testTimeout: 30_000 });

/** The package's own folder, where its packages are found. */
const PACKAGE = fileURLToPath(new URL("..", import.meta.url));

/**
 * The reader as an instance runs it: one file, confined to what it may
 * open. From sources it would be compiled at each start, and not confined.
 * Its time is longer than any test's here: what only time would stop fails.
 */
const BUNDLED = { heapMb: 512, timeMs: 60_000, entry: "" };
let bundle = "";

beforeAll(async () => {
  bundle = await mkdtemp(join(PACKAGE, "node_modules", ".reader-"));
  await build({
    entryPoints: [join(PACKAGE, "src", "import-reader.ts")],
    outdir: bundle,
    outExtension: { ".js": ".mjs" },
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "warning",
    plugins: [
      {
        name: "external-packages",
        setup(context) {
          context.onResolve({ filter: /^[^./]/ }, ({ path }) =>
            path.startsWith("@tableurdb/")
              ? undefined
              : { path, external: true },
          );
        },
      },
    ],
  });
  BUNDLED.entry = join(bundle, "import-reader.mjs");
});

afterAll(async () => {
  await rm(bundle, { recursive: true, force: true });
});

/** A reader of the test's own making, in the place of the product's. */
async function readerThat(does: string): Promise<string> {
  const entry = join(bundle, `${crypto.randomUUID()}.mjs`);
  await writeFile(entry, does);
  return entry;
}

describe("a parser's temporary files", () => {
  let root = "";
  let before: string | undefined;
  const leftovers = async () =>
    (await readdir(root)).filter((name) => name.startsWith("tableurdb-parse-"));

  beforeEach(async () => {
    before = process.env.TMPDIR;
    root = await mkdtemp(join(tmpdir(), "parse-root-"));
    process.env.TMPDIR = root;
  });
  afterEach(async () => {
    if (before === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = before;
    await rm(root, { recursive: true, force: true });
  });

  it("keeps a folder while it reads, and removes it when stopped part way", async () => {
    const rows = Array.from({ length: 300 }, (_, i) => [`Firm ${i}`, "Lyon"]);
    await onDisk(await workbook([["name", "city"], ...rows]), async (path) => {
      const { shape } = await scanImportFileIsolated(
        "xlsx",
        path,
        1_000,
        madeNames(),
        BUNDLED,
      );
      expect(await leftovers()).toEqual([]);
      const reading = readImportFileIsolated(shape, path, 10, 1_000, BUNDLED);
      expect((await reading.next()).done).toBe(false);
      expect(await leftovers()).toHaveLength(1);
      await reading.return(undefined);
      expect(await leftovers()).toEqual([]);
    });
  });
});

describe("isolated import reading", () => {
  it("scans, then reads in batches, CSV and XLSX in a process of its own", async () => {
    const lines = Array.from({ length: 5 }, (_, i) => `Firm ${i},Lyon`);
    const csv = await onDisk(
      `Name,City\n${lines.join("\n")}\n`,
      async (path) => {
        const scanned = await scanImportFileIsolated(
          "csv",
          path,
          100,
          madeNames(),
          BUNDLED,
        );
        const batches: SheetRow[][] = [];
        for await (const batch of readImportFileIsolated(
          scanned.shape,
          path,
          2,
          100,
          BUNDLED,
        )) {
          batches.push(batch);
        }
        return { scanned, batches };
      },
    );
    expect(csv.scanned.preview.headers).toEqual(["Name", "City"]);
    expect(csv.scanned.shape.total).toBe(5);
    expect(csv.batches.map((batch) => batch.length)).toEqual([2, 2, 1]);
    expect(csv.batches[2]).toEqual([{ line: 6, cells: ["Firm 4", "Lyon"] }]);
    const xlsx = await onDisk(
      await workbook([
        ["Name", "Amount"],
        ["Initech", "12"],
      ]),
      (path) => scanImportFileIsolated("xlsx", path, 100, madeNames(), BUNDLED),
    );
    expect(xlsx.preview.headers).toEqual(["Name", "Amount"]);
    expect(xlsx.preview.sample).toEqual([["Initech", "12"]]);
  });

  it("refuses a spreadsheet that declares more than it may inflate", async () => {
    const bomb = declareSize(await workbook([["a"]]), 0x7fffffff);
    expect(() => assertZipWithinLimits(bomb, PARSE_LIMITS.zip)).toThrow(
      "Invalid import",
    );
    await onDisk(bomb, async (path) => {
      await expect(
        assertZipFileWithinLimits(path, PARSE_LIMITS.zip),
      ).rejects.toThrow("Invalid import");
      await expect(
        scanImportFileIsolated("xlsx", path, 100, madeNames()),
      ).rejects.toThrow("Invalid import");
    });
    expect(() =>
      assertZipWithinLimits(Buffer.from("not a zip"), PARSE_LIMITS.zip),
    ).toThrow("Invalid import");
  });

  it("stops a workbook whose headers say less than it inflates to, as it inflates", async () => {
    // Each part declares a byte; the sheet inflates to some 60 KB.
    const rows = Array.from({ length: 2000 }, (_, i) => [`Firm ${i}`, "Lyon"]);
    const understated = declareSize(await workbook(rows), 1);
    const small = {
      ...BUNDLED,
      zip: { ...PARSE_LIMITS.zip, maxEntryBytes: 16_384 },
    };
    await onDisk(understated, async (path) => {
      // Its directory passes: only what it inflates to can stop it.
      await assertZipFileWithinLimits(path, small.zip);
      await expect(
        scanImportFileIsolated("xlsx", path, 10_000, madeNames(), small),
      ).rejects.toThrow("Invalid import");
      // Within what it may inflate to, the same file reads.
      const read = await scanImportFileIsolated(
        "xlsx",
        path,
        10_000,
        madeNames(),
        BUNDLED,
      );
      expect(read.shape.total).toBe(1999);
    });
  });

  it("reads a calendar twice as the same rows", async () => {
    const bytes = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:a",
      "SUMMARY:=Point",
      "DTSTART;VALUE=DATE:20200106",
      "RRULE:FREQ=WEEKLY;COUNT=3",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:b",
      "SUMMARY:Sans date",
      "END:VEVENT",
      "BEGIN:VTODO",
      "UID:c",
      "SUMMARY:Une tâche",
      "END:VTODO",
      "END:VCALENDAR",
    ].join("\r\n");
    await onDisk(bytes, async (path) => {
      const { shape, preview } = await scanImportFileIsolated(
        "ics",
        path,
        100,
        madeNames("fr"),
        BUNDLED,
      );
      expect(shape.headers.slice(0, 4)).toEqual([
        "Titre",
        "Début",
        "Fin",
        "Journée entière",
      ]);
      expect(shape.total).toBe(4);
      expect(shape.until).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(preview.calendar).toEqual({ until: shape.until, tasks: 1 });
      expect(preview.inferred.map(({ fieldType }) => fieldType)).toEqual([
        "text",
        "date",
        "date",
        "boolean",
        "text",
        "long_text",
        "text",
        "text",
        "long_text",
        "text",
        "text",
        "text",
      ]);
      const rows: SheetRow[] = [];
      for await (const batch of readImportFileIsolated(
        shape,
        path,
        Buffer.byteLength(bytes),
        100,
        BUNDLED,
      )) {
        rows.push(...batch);
      }
      expect(rows.map(({ cells }) => cells.slice(0, 2))).toEqual([
        ["=Point", "2020-01-06"],
        ["=Point", "2020-01-13"],
        ["=Point", "2020-01-20"],
        ["Sans date", ""],
      ]);
      expect(rows.at(-1)).toMatchObject({
        line: 5,
        unreadable: [1, 2],
        why: "event_without_date",
      });
      await expect(
        scanImportFileIsolated("ics", path, 3, madeNames(), BUNDLED),
      ).rejects.toMatchObject({ code: "import_too_large" });
    });
  });

  it("says why a file is refused, and which line is at fault", async () => {
    const read = (format: "csv" | "xlsx", bytes: string | Buffer) =>
      onDisk(bytes, (path) =>
        scanImportFileIsolated(format, path, 100, madeNames(), BUNDLED),
      );
    await expect(read("csv", "a,b\n1,2\n1,2,3\n")).rejects.toMatchObject({
      code: "import_line_too_long",
      detail: "3",
    });
    // The container of an `.xls`, or of a workbook with a password.
    const older = Buffer.alloc(1024);
    older.write("d0cf11e0a1b11ae1", "hex");
    await expect(read("xlsx", older)).rejects.toMatchObject({
      code: "import_old_excel",
    });
  });

  it("stops a pass that runs out of time", async () => {
    const big = "a,b\n" + "x,y\n".repeat(400_000);
    await onDisk(big, async (path) => {
      await expect(
        scanImportFileIsolated("csv", path, 1_000_000, madeNames(), {
          heapMb: 512,
          timeMs: 1,
        }),
      ).rejects.toThrow("Invalid import");
    });
  });

  it("keeps the row ceiling's message for the person who uploaded", async () => {
    const records = JSON.stringify(
      Array.from({ length: 1_001 }, () => ({ a: 1 })),
    );
    await onDisk(records, async (path) => {
      await expect(
        scanImportFileIsolated("json", path, 1_000, madeNames(), BUNDLED),
      ).rejects.toThrow("Too many rows to import");
    });
  });
});

describe("the process a file is read in", () => {
  it("ends alone when the file takes more than its memory", async () => {
    // One array that grows past a heap ends the whole process that holds
    // it, whatever the thread it grows in.
    const entry = await readerThat(`
        const items = [];
        for (;;) items.push(items.length + 0.5);`);
    await onDisk("Name\nInitech\n", async (path) => {
      const read = scanImportFileIsolated("csv", path, 100, madeNames(), {
        ...BUNDLED,
        heapMb: 64,
        entry,
      });
      await expect(read).rejects.toMatchObject({
        code: "invalid_import",
        cause: { message: "The reader ended: SIGABRT" },
      });
      // The place it held is free, and the next file is read.
      const next = await scanImportFileIsolated(
        "csv",
        path,
        100,
        madeNames(),
        BUNDLED,
      );
      expect(next.shape.total).toBe(1);
    });
  });

  it("opens its file, its code and its folder, and nothing else", async () => {
    const folder = await mkdtemp(join(tmpdir(), "reader-folder-"));
    try {
      await onDisk("Name\nInitech\n", async (path) => {
        const other = `${path}.other`;
        await writeFile(other, "another person's file");
        try {
          const attempt = (body: string) => `
            try { ${body}; console.log("allowed"); }
            catch (error) { console.log(error.code ?? error.message); }`;
          const { stdout } = await promisify(execFile)(
            process.execPath,
            [
              ...readerArgs({
                entry: BUNDLED.entry,
                path,
                folder,
                heapMb: 64,
              }),
              "--input-type=module",
              "--eval",
              `import { readFileSync, writeFileSync } from "node:fs";
               import { spawnSync } from "node:child_process";
               import { Worker } from "node:worker_threads";
               import { connect } from "node:net";
               ${attempt(`readFileSync(${JSON.stringify(path)})`)}
               ${attempt(`writeFileSync(${JSON.stringify(join(folder, "sheet"))}, "x")`)}
               ${attempt(`readFileSync(${JSON.stringify(other)})`)}
               ${attempt(`writeFileSync(${JSON.stringify(path)}, "x")`)}
               ${attempt(`writeFileSync(${JSON.stringify(BUNDLED.entry)}, "x")`)}
               ${attempt(`spawnSync("ls")`)}
               ${attempt(`new Worker("1", { eval: true })`)}
               connect(9, "127.0.0.1")
                 .once("connect", () => console.log("allowed"))
                 .once("error", (error) => console.log(error.code));`,
            ],
            { env: {} },
          );
          expect(stdout.trim().split("\n")).toEqual([
            "allowed",
            "allowed",
            ...Array.from({ length: 6 }, () => "ERR_ACCESS_DENIED"),
          ]);
        } finally {
          await rm(other);
        }
      });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it("is given nothing of the instance's environment", async () => {
    const entry = await readerThat(`
      process.once("message", () => {
        const headers = Object.keys(process.env).sort();
        process.send({
          kind: "scan",
          shape: { format: "csv", headers, headerLine: 1, total: 0 },
          preview: { headers, sample: [], total: 0 },
        });
      });
      process.send({ kind: "ready" });`);
    vi.stubEnv("READER_PROBE_SECRET", "secret");
    try {
      const { shape } = await onDisk("Name\n", (path) =>
        scanImportFileIsolated("csv", path, 100, madeNames(), {
          ...BUNDLED,
          entry,
        }),
      );
      expect(shape.headers).toEqual(["TEMP", "TMP", "TMPDIR"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("goes with the process that asked", async () => {
    const child = fork(BUNDLED.entry, [], {
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      serialization: "advanced",
    });
    const ended = new Promise((resolve) => child.once("exit", resolve));
    await new Promise((resolve) => child.once("message", resolve));
    child.disconnect();
    expect(await ended).toBe(0);
  });
});

describe("a reply from the reader", () => {
  const shape = {
    format: "csv" as const,
    headers: ["Name"],
    headerLine: 1,
    total: 1,
  };

  it("keeps a scan, a batch and a refusal it knows", () => {
    expect(readerReply({ kind: "ready" })).toEqual({ kind: "ready" });
    expect(
      readerReply({
        kind: "scan",
        shape,
        preview: { headers: ["Name"], sample: [["Initech"]], total: 1 },
      })?.kind,
    ).toBe("scan");
    expect(
      readerReply({ kind: "batch", rows: [{ line: 2, cells: ["Initech"] }] })
        ?.kind,
    ).toBe("batch");
    expect(readerReply({ kind: "error", code: "import_too_large" })).toEqual({
      kind: "error",
      code: "import_too_large",
    });
    const long = { kind: "error", code: "import_line_too_long" };
    expect(readerReply({ ...long, detail: "12" })).toEqual({
      ...long,
      detail: "12",
    });
    // Its detail is a number, and nothing a file could have written.
    for (const detail of ["<b>", "12 rows", "1".repeat(10), "", 12, {}]) {
      expect(readerReply({ ...long, detail })).toEqual(long);
    }
    expect(
      readerReply({ kind: "error", code: "access_denied" }),
    ).toBeUndefined();
    const kept = readerReply({
      kind: "scan",
      shape,
      preview: {
        headers: ["Name"],
        sample: [["Initech"]],
        total: 1,
        inferred: [{ fieldType: "text" }],
      },
    });
    expect(kept?.kind).toBe("scan");
    if (kept?.kind === "scan") {
      expect(kept.preview.inferred).toEqual([{ fieldType: "text" }]);
    }
  });

  it("keeps why an event is left out, and what kept a column from a type", () => {
    const row = { line: 2, cells: ["A"], unreadable: [0] };
    const batch = (why: unknown) =>
      readerReply({ kind: "batch", rows: [{ ...row, why }] });
    expect(batch("event_rule_unread")).toEqual({
      kind: "batch",
      rows: [{ ...row, why: "event_rule_unread" }],
    });
    for (const why of ["access_denied", 3, null]) {
      expect(batch(why)).toBeUndefined();
    }

    const preview = { headers: ["Name"], sample: [["A"]], total: 1 };
    const scan = (more: object) =>
      readerReply({ kind: "scan", shape, preview: { ...preview, ...more } });
    const stray = { fieldType: "number", count: 1, of: 60, first: "a dozen" };
    const calendar = { until: "2028-12-26", tasks: 2 };
    expect(
      scan({
        inferred: [{ fieldType: "text", stray: { ...stray, run: "x" } }],
        calendar: { ...calendar, run: "x" },
      }),
    ).toMatchObject({
      preview: { inferred: [{ fieldType: "text", stray }], calendar },
    });
    for (const wrong of [
      null,
      "x",
      { ...stray, fieldType: "formula" },
      { ...stray, count: -1 },
      { ...stray, of: "60" },
      { ...stray, first: "x".repeat(201) },
      { ...stray, first: undefined },
    ]) {
      expect(
        scan({ inferred: [{ fieldType: "text", stray: wrong }] }),
        JSON.stringify(wrong),
      ).toBeUndefined();
    }
    for (const wrong of [
      null,
      "x",
      { ...calendar, until: "soon" },
      { ...calendar, tasks: 1.5 },
      { until: "2028-12-26" },
    ]) {
      expect(scan({ calendar: wrong }), JSON.stringify(wrong)).toBeUndefined();
    }
  });

  it("keeps a cell as long as the reader holds one, and a long list", () => {
    const cell = "x".repeat(IMPORT_LIMITS.maxCell + 1);
    const items = Array.from({ length: 250 }, (_, index) => `item ${index}`);
    expect(
      readerReply({
        kind: "batch",
        rows: [{ line: 2, cells: [cell, "a"], lists: { 1: items } }],
      }),
    ).toEqual({
      kind: "batch",
      rows: [{ line: 2, cells: [cell, "a"], lists: { 1: items } }],
    });
    expect(
      readerReply({
        kind: "scan",
        shape,
        preview: { headers: ["Name"], sample: [[cell]], total: 1 },
      })?.kind,
    ).toBe("scan");
    expect(
      readerReply({
        kind: "batch",
        rows: [{ line: 2, cells: [`${cell}x`] }],
      }),
    ).toBeUndefined();
  });

  it("drops a reply that is not data, or not a reply", () => {
    const scanned = readerReply({
      kind: "scan",
      shape: { ...shape, importId: "stolen" },
      preview: {
        headers: ["Name"],
        sample: [["Initech"]],
        total: 1,
        importId: "stolen",
      },
    });
    expect(scanned?.kind).toBe("scan");
    if (scanned?.kind === "scan") {
      expect(scanned.preview).not.toHaveProperty("importId");
      expect(scanned.shape).not.toHaveProperty("importId");
      expect(scanned.preview.headers).toEqual(["Name"]);
    }
    expect(
      readerReply({
        kind: "batch",
        rows: [{ line: 2, cells: ["A"], lists: { 0: ["x"] }, extra: true }],
      }),
    ).toEqual({
      kind: "batch",
      rows: [{ line: 2, cells: ["A"], lists: { 0: ["x"] } }],
    });
    expect(readerReply({ kind: "scan" })).toBeUndefined();
    expect(readerReply({ kind: "scan", shape, preview: null })).toBeUndefined();
    expect(
      readerReply({ kind: "scan", shape, preview: "Name" }),
    ).toBeUndefined();
    expect(
      readerReply({
        kind: "batch",
        rows: [{ line: 2, cells: ["A"], lists: { 0: [1] } }],
      }),
    ).toBeUndefined();
    expect(
      readerReply({ kind: "batch", rows: [{ line: 2, cells: [1] }] }),
    ).toBeUndefined();
    expect(
      readerReply({ kind: "error", code: "access_denied" }),
    ).toBeUndefined();
    expect(
      readerReply({
        kind: "scan",
        shape,
        preview: {
          headers: ["Name"],
          sample: [["Initech"]],
          total: 1,
          inferred: [{ fieldType: "formula" }],
        },
      }),
    ).toBeUndefined();
    expect(
      readerReply({
        kind: "scan",
        shape,
        preview: {
          headers: ["Name"],
          sample: [["Initech"]],
          total: 1,
          inferred: [{ fieldType: "constructor" }],
        },
      }),
    ).toBeUndefined();
    expect(readerReply("ready")).toBeUndefined();
    expect(
      readerReply({ kind: "ready", run: () => undefined }),
    ).toBeUndefined();
  });
});

describe("a reader that answers twice", () => {
  it("stops at the reply it refuses and drops the one after", async () => {
    const entry = await readerThat(`
        process.send({ kind: "ready" });
        process.once("message", () => {
          process.send({ kind: "not-a-reply" });
          process.send({
            kind: "scan",
            shape: { format: "csv", headers: ["Name"], headerLine: 1, total: 1 },
            preview: { headers: ["Name"], sample: [["Initech"]], total: 1 },
          });
        });
      `);
    await onDisk("Name\nInitech\n", async (path) => {
      await expect(
        scanImportFileIsolated("csv", path, 100, madeNames(), {
          ...BUNDLED,
          entry,
        }),
      ).rejects.toMatchObject({ code: "invalid_import" });
    });
  });
});

describe("files read at once", () => {
  it("gives a place back once, to whoever waited first", async () => {
    const places = new ReadPlaces(1);
    const first = places.tryTake();
    expect(first).toBeDefined();
    expect(places.tryTake()).toBeUndefined();
    const order: string[] = [];
    const second = places.take().then((give) => {
      order.push("second");
      return give;
    });
    const third = places.take().then((give) => {
      order.push("third");
      return give;
    });
    first?.();
    first?.();
    (await second)();
    (await third)();
    expect(order).toEqual(["second", "third"]);
    // Every place is back, and no more than the ceiling.
    expect(places.tryTake()).toBeDefined();
    expect(places.tryTake()).toBeUndefined();
  });

  it("keeps a place for a first pass while imports read", async () => {
    const places = new ReadPlaces(3);
    const imports = [await places.take(), await places.take()];
    let third: (() => void) | undefined;
    const waiting = places.take().then((give) => {
      third = give;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    // The third import waits; a person's first pass still reads.
    expect(third).toBeUndefined();
    const pass = places.tryTake();
    expect(pass).toBeDefined();
    expect(places.tryTake()).toBeUndefined();
    // A first pass done gives its place to nobody who waits.
    pass?.();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(third).toBeUndefined();
    // An import done lets the next in.
    imports[0]?.();
    await waiting;
    expect(third).toBeDefined();
    imports[1]?.();
    third?.();
    expect(places.tryTake()).toBeDefined();
  });

  it("refuses a first pass past them, and lets an import's reading wait", async () => {
    await onDisk("Name\nInitech\n", async (path) => {
      const { shape } = await scanImportFileIsolated(
        "csv",
        path,
        100,
        madeNames(),
        BUNDLED,
      );
      const held: Array<() => void> = [];
      for (let place = READ_PLACES.tryTake(); place;) {
        held.push(place);
        place = READ_PLACES.tryTake();
      }
      try {
        await expect(
          scanImportFileIsolated("csv", path, 100, madeNames(), BUNDLED),
        ).rejects.toThrow("Too many files read at once");
        let read: SheetRow[] | undefined;
        const reading = (async () => {
          const rows: SheetRow[] = [];
          for await (const batch of readImportFileIsolated(
            shape,
            path,
            10,
            100,
            BUNDLED,
          )) {
            rows.push(...batch);
          }
          read = rows;
        })();
        // It waits in line, its reader not started.
        await vi.waitFor(() => {
          expect(READ_PLACES.waiters).toBe(1);
        });
        expect(read).toBeUndefined();
        held.pop()?.();
        await reading;
        expect(read).toEqual([{ line: 2, cells: ["Initech"] }]);
      } finally {
        for (const give of held) give();
      }
    });
  });
});
