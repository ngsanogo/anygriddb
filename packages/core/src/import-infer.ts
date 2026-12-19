import { coerceCellValue, isEmail, isHttpUrl } from "./cell-values";
import { OPTION_COLORS, type SelectOption } from "./field-config";
import type { WritableType } from "./field-types";
import { isIsoDateTime } from "./iso-date";
import { isAmbiguousDate, readInstantText } from "./typed-text";

export type InferredField = {
  fieldType: WritableType;
  options?: SelectOption[];
};

const SAMPLE = 2_000;
/** The options a single select is guessed with, at most. */
const SELECT_OPTIONS = 25;

const PLAIN = { config: {} };
/** An instant at midnight in UTC: a day, as many files write one. */
const MIDNIGHT = /T00:00(:00)?(\.0+)?(Z|[+-]00:00)$/;

/**
 * Whether digits are a code and no quantity: a postal code, an account or
 * a part number that begins with a zero, a telephone number that begins
 * with one or with a plus. A number field would keep `01000` as 1000.
 */
export function isDigitCode(value: string): boolean {
  const text = value.trim();
  return /^[+-]?0\s?\d/.test(text) || /^\+\d[\d\s]{6,}$/.test(text);
}

/**
 * A field type guessed from text values seen one at a time, as many as
 * come: the same guess as `inferFieldType` makes of them all, holding
 * only what each candidate type still needs. Empty cells are ignored.
 */
export class FieldGuess {
  private seen = 0;
  private boolean = true;
  private number = true;
  /** Every value names an instant or a day, and one at least its time. */
  private datetime = true;
  private timed = false;
  private date = true;
  private email = true;
  private url = true;
  private long = false;
  private short = true;
  private many = false;
  private readonly lowered = new Set<string>();
  private readonly distinct = new Set<string>();

  /**
   * `asked`: the file's reader will be asked what its commas are and which
   * comes first in its dates, so `1,234` counts as a number and `03/04/2026`
   * as a date. Otherwise they stay texts, kept as written.
   */
  constructor(private readonly asked = false) {}

  add(raw: string): void {
    const value = raw.trim();
    if (value === "") return;
    this.seen += 1;
    if (this.boolean) {
      if (
        coerceCellValue({ fieldType: "boolean", ...PLAIN }, value) === undefined
      ) {
        this.boolean = false;
      } else if (this.lowered.size <= 4) {
        this.lowered.add(value.toLowerCase());
      }
    }
    if (
      this.number &&
      (isDigitCode(value) ||
        coerceCellValue(
          { fieldType: "number", ...PLAIN },
          value,
          this.asked ? { decimalMark: "." } : {},
        ) === undefined)
    ) {
      this.number = false;
    }
    if (this.datetime || this.date) {
      const day = this.isDay(value);
      if (!day) this.date = false;
      if (day || !this.datetime) {
        // A day among times is the one at midnight, as a workbook holds it.
      } else if (this.isInstant(value)) this.timed = true;
      else this.datetime = false;
    }
    if (this.email && !isEmail(value)) this.email = false;
    if (this.url && !isHttpUrl(value)) this.url = false;
    if (value.length > 255 || value.includes("\n")) this.long = true;
    if (value.length > 40) this.short = false;
    if (!this.many) {
      this.distinct.add(value);
      if (this.distinct.size > SELECT_OPTIONS) this.many = true;
    }
  }

  /** A day, or the midnight in UTC that stands for one. */
  private isDay(value: string): boolean {
    if (isIsoDateTime(value)) return MIDNIGHT.test(value);
    return (
      coerceCellValue({ fieldType: "date", ...PLAIN }, value) !== undefined ||
      (this.asked && isAmbiguousDate(value) && !/[\sT]\d/.test(value))
    );
  }

  /** A day and its time, with its zone or without: `2026-07-01 14:30`. */
  private isInstant(value: string): boolean {
    return (
      readInstantText(value, {
        timeZone: "UTC",
        ...(this.asked && isAmbiguousDate(value)
          ? { order: "day-first" as const }
          : {}),
      }) !== undefined
    );
  }

  /**
   * The guess so far. A short list of repeated values becomes a single
   * select with options.
   */
  result(): InferredField {
    if (this.seen === 0) return { fieldType: "text" };
    if (this.boolean && this.lowered.size <= 4) return { fieldType: "boolean" };
    if (this.number) return { fieldType: "number" };
    if (this.datetime && this.timed) return { fieldType: "datetime" };
    if (this.date) return { fieldType: "date" };
    if (this.email) return { fieldType: "email" };
    if (this.url) return { fieldType: "url" };
    if (this.long) return { fieldType: "long_text" };
    const repeated =
      this.seen >= 5 &&
      !this.many &&
      this.distinct.size <= Math.min(SELECT_OPTIONS, Math.floor(this.seen / 2));
    if (repeated && this.short) {
      return {
        fieldType: "single_select",
        options: [...this.distinct].map((name, index) => ({
          name: name.slice(0, 80),
          color: OPTION_COLORS[index % OPTION_COLORS.length] ?? "gray",
        })),
      };
    }
    return { fieldType: "text" };
  }
}

/**
 * Guesses a field type from imported text values, the first 2,000 of
 * them. Empty cells are ignored. A short list of repeated values becomes
 * a single select with options.
 */
export function inferFieldType(
  raw: readonly string[],
  asked = false,
): InferredField {
  const guess = new FieldGuess(asked);
  for (const value of raw.slice(0, SAMPLE)) guess.add(value);
  return guess.result();
}
