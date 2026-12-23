import { type AppError, ceilingOf } from "@tableurdb/core";
import type { SheetRow } from "../import-file.js";

const MAX_ERRORS = ceilingOf("import.errors_listed");

type ImportError = {
  /** Line in the source file, the header being line 1. */
  line: number;
  column: string;
  value: string;
  message: "Invalid value" | "Row locked" | "Refused";
  /** What a client's database refused (ADR 0028), as an error code. */
  code?: string;
  detail?: string;
};

/** Why a line is refused, its number apart. */
export type Refusal = Omit<ImportError, "line">;

/**
 * Where an import that only adds rows stands in its file (ADR 0149): the
 * lines done, written in the transaction that wrote the last of them,
 * and what it counted and reported of them.
 */
export type ImportCheckpoint = {
  line: number;
  inserted: number;
  failed: number;
  emptyFormulas: number;
  errors: ImportError[];
};

/** A line whose key a later line of the file wrote again. */
type ReplacedLine = { line: number; by: number; key: string };

/** A key written by `line`, over the `earlier` lines of its batch. */
export type KeyedLine = {
  key: string;
  line: number;
  earlier: readonly number[];
};

export type ImportCounts = {
  inserted: number;
  updated: number;
  /** Rows found by their key that held what their line says already. */
  unchanged: number;
  failed: number;
  errors: ImportError[];
  /** Lines replaced by a later one with the same key: the last one wins. */
  replaced: number;
  /** The first of them, each with the line that replaced it. */
  replacedLines: ReplacedLine[];
  /** Formula cells with no stored value, left empty. */
  emptyFormulas: number;
};

/**
 * A value quoted in a report, which is kept as JSON: a NUL is shown by its
 * picture, and a character cut in two by the replacement mark.
 */
function reportedText(text: string): string {
  return Buffer.from(text.replaceAll("\0", "\u2400")).toString();
}

/** What an import wrote, refused and replaced, one batch after another. */
export class ImportReport {
  inserted: number;
  updated = 0;
  unchanged = 0;
  private readonly errors: ImportError[];
  private replaced = 0;
  private readonly replacedLines: ReplacedLine[] = [];
  /** The last line that wrote each key, from one batch to the next. */
  private readonly keyLines = new Map<string, number>();
  /** What the batches before this one counted. */
  private before: { failed: number; emptyFormulas: number };
  /** Lines of this batch that were refused. */
  private readonly refused = new Set<number>();
  /** This batch's lines, each with its formula cells left empty. */
  private batch: ReadonlyArray<{ line: number; empty: number }> = [];

  /** `resume`: where an import taken up again had stopped. */
  constructor(resume?: ImportCheckpoint) {
    this.inserted = resume?.inserted ?? 0;
    this.errors = [...(resume?.errors ?? [])];
    this.before = {
      failed: resume?.failed ?? 0,
      emptyFormulas: resume?.emptyFormulas ?? 0,
    };
  }

  startBatch(rows: readonly SheetRow[]): void {
    const { failed, emptyFormulas } = this.countsTo(Infinity);
    this.before = { failed, emptyFormulas };
    this.refused.clear();
    this.batch = rows.map((row) => ({
      line: row.line,
      empty: row.emptyFormulas ?? 0,
    }));
  }

  /** Refuses a line, once for each cell at fault: it counts as one. */
  refuse(line: number, refusal: Refusal): void {
    this.refused.add(line);
    if (this.errors.length < MAX_ERRORS) {
      this.errors.push({
        line,
        ...refusal,
        value: reportedText(refusal.value),
      });
    }
  }

  /** Refuses a line for what its write was answered. */
  refuseWrite(line: number, error: AppError): void {
    this.refuse(line, {
      column: error.detail ?? "",
      value: "",
      message: "Refused",
      code: error.code,
      ...(error.detail ? { detail: error.detail } : {}),
    });
  }

  /** Counts the lines each key written replaced, a refused one's apart. */
  settleKeys(written: readonly KeyedLine[]): void {
    for (const { key, line, earlier } of written) {
      if (this.refused.has(line)) continue;
      const last = this.keyLines.get(key);
      for (const over of last === undefined ? earlier : [last, ...earlier]) {
        this.replaced += 1;
        if (this.replacedLines.length < MAX_ERRORS) {
          this.replacedLines.push({
            line: over,
            by: line,
            key: reportedText(key.slice(0, 80)),
          });
        }
      }
      this.keyLines.set(key, line);
    }
  }

  /** Where the import stands once the lines up to `line` are done. */
  stateAt(line: number, inserted: number): ImportCheckpoint {
    return {
      line,
      inserted,
      ...this.countsTo(line),
      errors: this.errors.filter((error) => error.line <= line),
    };
  }

  counts(): ImportCounts {
    return {
      inserted: this.inserted,
      updated: this.updated,
      unchanged: this.unchanged,
      ...this.countsTo(Infinity),
      errors: this.errors,
      replaced: this.replaced,
      replacedLines: this.replacedLines,
    };
  }

  private countsTo(line: number): { failed: number; emptyFormulas: number } {
    return {
      failed:
        this.before.failed +
        [...this.refused].filter((refused) => refused <= line).length,
      emptyFormulas: this.batch.reduce(
        (sum, row) => (row.line <= line ? sum + row.empty : sum),
        this.before.emptyFormulas,
      ),
    };
  }
}
