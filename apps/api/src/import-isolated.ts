import { type ChildProcess, fork } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  AppError,
  IMPORT_FORMATS,
  type ImportFormat,
  ceilingOf,
} from "@anygriddb/core";
import { confinedArgs } from "./confined-process.js";
import { folderPrefix } from "./files/local-folder.js";
import type {
  ImportPreview,
  Inflation,
  SheetRow,
  SheetShape,
  WorkbookSheet,
} from "./import-file.js";
import { assertZipFileWithinLimits, type ZipLimits } from "./zip-limits.js";

/**
 * What reading an import file may use before it is stopped (ADRs 0025,
 * 0064, 0203): a heap of its own, a time for the first pass over the whole
 * file, and a time for each batch of the second, the writes between
 * batches apart.
 */
export const PARSE_LIMITS = {
  heapMb: ceilingOf("import.parse_heap_mb"),
  scanMs: ceilingOf("import.scan_ms"),
  batchMs: ceilingOf("import.batch_ms"),
  zip: {
    maxEntries: ceilingOf("import.zip_entries"),
    maxEntryBytes: ceilingOf("import.zip_entry_bytes"),
    maxTotalBytes: ceilingOf("import.zip_total_bytes"),
  },
} as const;

type ParseLimits = {
  heapMb: number;
  timeMs: number;
  zip?: ZipLimits;
  /** The reader's code, when it is not the one beside this file. */
  entry?: string;
};

/**
 * Files read at once for this process, each by a process with a heap of its
 * own. A first pass, which a person waits for, takes any free place or is
 * refused at once, as an upload is (`imports_busy`). An import's reading
 * waits its turn, and those that wait hold one place less than there are:
 * an import of a large file holds its place for minutes, and imports
 * alone would otherwise refuse every first pass while they read.
 */
export class ReadPlaces {
  private taken = 0;
  private takenByWaiters = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(private readonly ceiling: number) {}

  /** Those who wait for a place now. */
  get waiters(): number {
    return this.waiting.length;
  }

  /** A place, or undefined when every one is taken. */
  tryTake(): (() => void) | undefined {
    if (this.taken >= this.ceiling) return undefined;
    this.taken += 1;
    return this.giveBack(false);
  }

  /** A place, once there is one for those who wait: in the order asked. */
  async take(): Promise<() => void> {
    if (this.waiting.length === 0 && this.roomForWaiters()) {
      this.taken += 1;
      this.takenByWaiters += 1;
    } else {
      // Counted for it by `wake`, before it is woken.
      await new Promise<void>((resolve) => {
        this.waiting.push(resolve);
      });
    }
    return this.giveBack(true);
  }

  private roomForWaiters(): boolean {
    return (
      this.taken < this.ceiling &&
      this.takenByWaiters < Math.max(1, this.ceiling - 1)
    );
  }

  /** Gives the place back once, and lets in who waits, if there is room. */
  private giveBack(waited: boolean): () => void {
    let given = false;
    return () => {
      if (given) return;
      given = true;
      this.taken -= 1;
      if (waited) this.takenByWaiters -= 1;
      this.wake();
    };
  }

  private wake(): void {
    while (this.waiting.length > 0 && this.roomForWaiters()) {
      this.taken += 1;
      this.takenByWaiters += 1;
      this.waiting.shift()?.();
    }
  }
}

export const READ_PLACES = new ReadPlaces(ceilingOf("import.reads_at_once"));

/** A place for a first pass, which a person waits for: now, or refused. */
function placeNow(): () => void {
  const place = READ_PLACES.tryTake();
  if (!place) throw new AppError("imports_busy");
  return place;
}

/** What the reader may let an archive inflate to: what it may declare. */
function inflationOf(zip: ZipLimits): Inflation {
  return { entryBytes: zip.maxEntryBytes, totalBytes: zip.maxTotalBytes };
}

/** What the reader is asked to do. */
export type ReaderTask =
  | {
      mode: "scan";
      format: ImportFormat;
      path: string;
      maxRows: number;
      blank: string;
      inflated: Inflation;
    }
  | {
      mode: "workbook";
      path: string;
      maxRows: number;
      blank: string;
      inflated: Inflation;
    }
  | {
      mode: "read";
      shape: SheetShape;
      path: string;
      size: number;
      maxRows: number;
      inflated: Inflation;
    };

const FORMATS = new Set<string>(IMPORT_FORMATS);

/** A value the reader may send: JSON, and `undefined`, which its rows hold. */
function plainReply(value: unknown, depth: number): boolean {
  if (depth > 12) return false;
  if (value === undefined || value === null || typeof value === "boolean") {
    return true;
  }
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return value.length <= 2_000_000;
  if (Array.isArray(value)) {
    return (
      value.length <= 100_000 &&
      value.every((item) => plainReply(item, depth + 1))
    );
  }
  if (typeof value !== "object") return false;
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  const entries = Object.entries(value);
  return (
    entries.length <= 200 &&
    entries.every(([, item]) => plainReply(item, depth + 1))
  );
}

function sheetShape(value: unknown): value is SheetShape {
  if (!plainReply(value, 0) || value === null || typeof value !== "object") {
    return false;
  }
  const shape = value as SheetShape;
  return (
    FORMATS.has(shape.format) &&
    Array.isArray(shape.headers) &&
    shape.headers.every((header) => typeof header === "string") &&
    Number.isInteger(shape.headerLine) &&
    Number.isInteger(shape.total)
  );
}

function sheetRow(value: unknown): value is SheetRow {
  if (!plainReply(value, 0) || value === null || typeof value !== "object") {
    return false;
  }
  const row = value as SheetRow;
  return (
    Number.isInteger(row.line) &&
    Array.isArray(row.cells) &&
    row.cells.every((cell) => typeof cell === "string")
  );
}

/**
 * A reply from the reader, or none when it is not one: the process is
 * confined, and what it sends is read as data before anything is kept.
 */
export function readerReply(raw: unknown): ReaderReply | undefined {
  if (!plainReply(raw, 0) || raw === null || typeof raw !== "object") {
    return undefined;
  }
  const kind = (raw as { kind?: unknown }).kind;
  if (kind === "ready" || kind === "done") return { kind };
  if (kind === "error") {
    const code = (raw as { code?: unknown }).code;
    return code === "invalid_import" || code === "import_too_large"
      ? { kind, code }
      : undefined;
  }
  if (kind === "scan") {
    const reply = raw as { shape?: unknown; preview?: unknown };
    return sheetShape(reply.shape) && plainReply(reply.preview, 0)
      ? {
          kind,
          shape: reply.shape,
          preview: reply.preview as ImportPreview,
        }
      : undefined;
  }
  if (kind === "workbook") {
    const sheets = (raw as { sheets?: unknown }).sheets;
    return Array.isArray(sheets) &&
      sheets.every(
        (sheet) =>
          plainReply(sheet, 0) &&
          sheet !== null &&
          typeof sheet === "object" &&
          sheetShape((sheet as WorkbookSheet).shape),
      )
      ? { kind, sheets: sheets as WorkbookSheet[] }
      : undefined;
  }
  if (kind === "batch") {
    const rows = (raw as { rows?: unknown }).rows;
    return Array.isArray(rows) && rows.every((row) => sheetRow(row))
      ? { kind, rows }
      : undefined;
  }
  return undefined;
}

/** What it answers. Only the refusals a person can act on cross over. */
export type ReaderReply =
  | { kind: "ready" }
  | { kind: "scan"; shape: SheetShape; preview: ImportPreview }
  | { kind: "workbook"; sheets: WorkbookSheet[] }
  | { kind: "batch"; rows: SheetRow[] }
  | { kind: "done" }
  | { kind: "error"; code: "invalid_import" | "import_too_large" };

/** From sources (tsx, Vitest) the reader is TypeScript; in the bundle, not. */
function readerEntry(): string {
  const beside = import.meta.url.endsWith(".ts")
    ? "./import-reader.ts"
    : "./import-reader.js";
  return fileURLToPath(new URL(beside, import.meta.url));
}

/**
 * How the reader of `path` is started: confined to its own code, that file
 * and `folder` (`confinedArgs`). From sources it is compiled as it loads,
 * which takes a process and a cache of its own: only its heap is held.
 */
export function readerArgs(input: {
  entry: string;
  path: string;
  folder: string;
  heapMb: number;
}): string[] {
  const { entry, path, folder, heapMb } = input;
  return entry.endsWith(".ts")
    ? ["--import", "tsx", `--max-old-space-size=${String(heapMb)}`]
    : confinedArgs({
        entry,
        sample: "exceljs",
        heapMb,
        reads: [path],
        writes: [folder],
      });
}

/**
 * A process for one task, with a capped heap, and its replies in the order
 * they come. A reply waited for longer than `timeMs`, a crash, or an exit
 * ends it with `invalid_import`.
 */
class FileReader {
  private readonly child: ChildProcess;
  /** Once the process is there no more, or never was. */
  private readonly gone: Promise<void>;
  private readonly replies: ReaderReply[] = [];
  private failure: unknown;
  private waiting: (() => void) | undefined;
  private timer: NodeJS.Timeout | undefined;
  /** Where its parser spills a sheet: a process killed cleans nothing. */
  private readonly folder: string;

  constructor(task: ReaderTask, { heapMb, entry }: ParseLimits) {
    const code = entry ?? readerEntry();
    this.folder = mkdtempSync(folderPrefix("parse"));
    const child = fork(code, [], {
      execArgv: readerArgs({
        entry: code,
        path: task.path,
        folder: this.folder,
        heapMb,
      }),
      // Nothing of the instance: no address, no key.
      env: { TMPDIR: this.folder, TMP: this.folder, TEMP: this.folder },
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      // Rows hold what JSON would lose: `undefined`, sparse arrays.
      serialization: "advanced",
    });
    this.child = child;
    child.on("message", (raw) => {
      const reply = readerReply(raw);
      if (!reply) {
        this.fail(new AppError("invalid_import"));
        return;
      }
      if (reply.kind === "ready") {
        this.tell(task);
        return;
      }
      this.replies.push(reply);
      this.wake();
    });
    this.gone = new Promise((resolve) => {
      // Out of memory, or a crash inside the parser.
      child.once("exit", (status, signal) => {
        resolve();
        const cause = new Error(
          `The reader ended: ${signal ?? String(status)}`,
        );
        this.fail(new AppError("invalid_import", { cause }));
      });
      child.on("error", (cause) => {
        // A process that never started says so here, and never exits.
        if (child.pid === undefined) resolve();
        this.fail(new AppError("invalid_import", { cause }));
      });
    });
  }

  /** The next reply, within `timeMs` of asking for it. */
  async next(timeMs: number): Promise<ReaderReply> {
    if (this.replies.length === 0 && this.failure === undefined) {
      this.timer = setTimeout(() => {
        this.fail(new AppError("invalid_import"));
      }, timeMs);
      await new Promise<void>((resolve) => {
        this.waiting = resolve;
      });
    }
    const reply = this.replies.shift();
    if (reply) return reply;
    throw this.failure;
  }

  /** Lets the reader read its next batch. */
  more(): void {
    this.tell("next");
  }

  /** Ends the process, which has no say in it, and removes its folder. */
  async stop(): Promise<void> {
    clearTimeout(this.timer);
    this.child.kill("SIGKILL");
    await this.gone;
    await rm(this.folder, { recursive: true, force: true });
  }

  private tell(message: ReaderTask | "next"): void {
    // Told to a process that has just ended, it is its end that counts.
    this.child.send(message, () => undefined);
  }

  private fail(error: unknown): void {
    this.failure ??= error;
    this.wake();
  }

  private wake(): void {
    clearTimeout(this.timer);
    const resolve = this.waiting;
    this.waiting = undefined;
    resolve?.();
  }
}

function refused(reply: ReaderReply): never {
  throw new AppError(reply.kind === "error" ? reply.code : "invalid_import");
}

/**
 * The first pass over an uploaded file, in a process of its own: its
 * columns, how many rows it holds, and a sample. A spreadsheet's zip directory is
 * checked first, before anything is inflated.
 */
export async function scanImportFileIsolated(
  format: ImportFormat,
  path: string,
  maxRows: number,
  blank: string,
  limits?: ParseLimits,
): Promise<{ shape: SheetShape; preview: ImportPreview }> {
  const held = { ...PARSE_LIMITS, timeMs: PARSE_LIMITS.scanMs, ...limits };
  const { timeMs, zip } = held;
  const place = placeNow();
  try {
    if (format === "xlsx") await assertZipFileWithinLimits(path, zip);
    const reader = new FileReader(
      {
        mode: "scan",
        format,
        path,
        maxRows,
        blank,
        inflated: inflationOf(zip),
      },
      held,
    );
    try {
      const reply = await reader.next(timeMs);
      if (reply.kind !== "scan") refused(reply);
      return { shape: reply.shape, preview: reply.preview };
    } finally {
      await reader.stop();
    }
  } finally {
    place();
  }
}

/**
 * The first pass over an uploaded workbook, in a process of its own:
 * each of its worksheets that holds a header (ADR 0078). Its zip directory is
 * checked first, before anything is inflated.
 */
export async function scanWorkbookIsolated(
  path: string,
  maxRows: number,
  blank: string,
  limits?: ParseLimits,
): Promise<WorkbookSheet[]> {
  const held = { ...PARSE_LIMITS, timeMs: PARSE_LIMITS.scanMs, ...limits };
  const { timeMs, zip } = held;
  const place = placeNow();
  try {
    await assertZipFileWithinLimits(path, zip);
    const reader = new FileReader(
      { mode: "workbook", path, maxRows, blank, inflated: inflationOf(zip) },
      held,
    );
    try {
      const reply = await reader.next(timeMs);
      if (reply.kind !== "workbook") refused(reply);
      return reply.sheets;
    } finally {
      await reader.stop();
    }
  } finally {
    place();
  }
}

/**
 * The file's rows, `size` at a time, read in a process of its own as the
 * first pass found them. The reader reads the next batch while the caller
 * writes this one, and never more.
 */
export async function* readImportFileIsolated(
  shape: SheetShape,
  path: string,
  size: number,
  maxRows: number,
  limits?: ParseLimits,
): AsyncGenerator<SheetRow[]> {
  const held = { ...PARSE_LIMITS, timeMs: PARSE_LIMITS.batchMs, ...limits };
  const { timeMs, zip } = held;
  const place = await READ_PLACES.take();
  try {
    if (shape.format === "xlsx") await assertZipFileWithinLimits(path, zip);
    const reader = new FileReader(
      { mode: "read", shape, path, size, maxRows, inflated: inflationOf(zip) },
      held,
    );
    try {
      for (;;) {
        const reply = await reader.next(timeMs);
        if (reply.kind === "done") return;
        if (reply.kind !== "batch") refused(reply);
        reader.more();
        yield reply.rows;
      }
    } finally {
      await reader.stop();
    }
  } finally {
    place();
  }
}
