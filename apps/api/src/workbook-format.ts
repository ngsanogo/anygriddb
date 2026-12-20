/**
 * What a workbook's number formats say: what they show of a number, for an
 * import, and how a field's numbers are shown, for an export.
 */
import type { EngineColumn } from "@anygriddb/core";

/** What a number format shows of the number in its cell, beside a number. */
type Shown =
  /** A time of day, or hours past a day's: `08:30`, `26:15`. */
  | { as: "clock"; fraction: boolean }
  /** Hours counted whole, however many days they make: `[h]:mm`. */
  | { as: "elapsed"; fraction: boolean }
  /** A hundred times the number: 0.2 is `20%`. */
  | { as: "percent" }
  /** Digits to a fixed count, as a code has and no quantity: `00000`. */
  | { as: "code"; pattern: string };

const DAY_MS = 86_400_000;
const DAY_SECONDS = 86_400;
/** Days a workbook counts from: 1900's, and the ones some older files use. */
const FROM_1900 = Date.UTC(1899, 11, 30);
const FROM_1904 = Date.UTC(1904, 0, 1);
/**
 * A year, in days. A time shown alone is a time of day or a count of hours
 * up to there, and past it the time of a day whose date its format leaves out.
 */
const YEAR = 366;

function shownBy(format: string): Shown | undefined {
  const [first = ""] = format.split(";", 1);
  const pattern = first.replaceAll(/" +"|\\ /g, " ");
  if (/^0[0# ]*[0#]$/.test(pattern)) return { as: "code", pattern };
  // What it writes as it is (`"h"`, `\h`), and the room it leaves (`_)`).
  const [symbols = ""] = format
    .replaceAll(/"[^"]*"|\\.|_.|\*./g, "")
    .toLowerCase()
    .split(";", 1);
  // A second's fraction, where it shows one: `mm:ss.0`.
  const fraction = /s\]?\.0/.test(symbols);
  if (/\[(h+|m+|s+)\]/.test(symbols)) return { as: "elapsed", fraction };
  // A place for a digit, but a second's tenths, is a number's: `0.00 CHF`.
  const plain = symbols.replaceAll(/\[[^[\]]*\]|am\/pm|a\/p|\.0+/g, "");
  if (/[hs]/.test(plain) && !/[ydbeg0#?]/.test(plain)) {
    return { as: "clock", fraction };
  }
  return plain.includes("%") ? { as: "percent" } : undefined;
}

/**
 * A number times a power of ten, its digits kept: a hundred times 0.07 is 7,
 * where the product gives 7.000000000000001.
 */
function shifted(value: number, places: number): number {
  const [digits = "", exponent = "0"] = String(value).split("e");
  return Number(`${digits}e${String(Number(exponent) + places)}`);
}

/** A whole number in its format's places, from the last: `01 23 45 67 89`. */
function codeText(value: number, pattern: string): string {
  let left = String(value);
  let text = "";
  for (let at = pattern.length - 1; at >= 0; at -= 1) {
    const place = pattern[at];
    if (place === " ") text = ` ${text}`;
    else if (left !== "") {
      text = `${left.slice(-1)}${text}`;
      left = left.slice(0, -1);
    } else if (place === "0") text = `0${text}`;
  }
  return `${left}${text}`;
}

function clockText(
  days: number,
  hourDigits: number,
  fraction: boolean,
): string {
  const finest = fraction ? 1000 : 1;
  const parts = Math.round(Math.abs(days) * DAY_SECONDS * finest);
  const seconds = Math.floor(parts / finest);
  const millis = parts % finest;
  const two = (part: number) => String(part).padStart(2, "0");
  const hours = String(Math.floor(seconds / 3600)).padStart(hourDigits, "0");
  const minutes = two(Math.floor(seconds / 60) % 60);
  const rest =
    millis > 0
      ? `:${two(seconds % 60)}.${String(millis).padStart(3, "0")}`
      : seconds % 60 > 0
        ? `:${two(seconds % 60)}`
        : "";
  return `${days < 0 ? "-" : ""}${hours}:${minutes}${rest}`;
}

/** Reads what one worksheet's number formats show. */
export class ShownNumbers {
  private readonly formats = new Map<string, Shown | undefined>();
  private readonly start: number;

  /** `from1904`: the workbook counts its days from 1904. */
  constructor(from1904: boolean) {
    this.start = from1904 ? FROM_1904 : FROM_1900;
  }

  /**
   * The text of a number, or of the date it was read as, where its format
   * shows a time alone, a percentage or a code; nothing where the value says
   * it by itself.
   */
  read(
    value: unknown,
    format: string | undefined,
  ): { text: string; clock: boolean } | undefined {
    if (!format || !(typeof value === "number" || value instanceof Date)) {
      return undefined;
    }
    if (!this.formats.has(format)) this.formats.set(format, shownBy(format));
    const shown = this.formats.get(format);
    if (!shown) return undefined;
    if (shown.as === "code") {
      return typeof value === "number" &&
        Number.isSafeInteger(value) &&
        value >= 0
        ? { text: codeText(value, shown.pattern), clock: false }
        : undefined;
    }
    if (shown.as === "percent") {
      // As one typed, pasted, or read from a CSV file: `20%` is 20.
      return typeof value === "number" && Number.isFinite(value)
        ? { text: String(shifted(value, 2)), clock: false }
        : undefined;
    }
    const days =
      typeof value === "number"
        ? value
        : (value.getTime() - this.start) / DAY_MS;
    if (!Number.isFinite(days)) return undefined;
    if (shown.as === "clock" && Math.abs(days) >= YEAR) return undefined;
    return {
      text: clockText(days, shown.as === "clock" ? 2 : 1, shown.fraction),
      clock: true,
    };
  }
}

/** How an export writes a field's numbers: their cells' format and unit. */
export type WrittenNumbers = {
  format: string;
  /** The cell's number, from the field's. */
  cell: (value: number) => number;
  /** The format of a value the field's own would show cut short. */
  finer?: (value: number) => string | undefined;
};

/**
 * The sign a currency is told by anywhere (`€`, `US$`, `CA$`, `CHF`), and the
 * decimals its amounts are written with: two for most, none for the yen.
 */
function currencyOf(currency: string): { sign: string; decimals: number } {
  const amounts = new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
  });
  const sign = amounts
    .formatToParts(0)
    .find((part) => part.type === "currency");
  return {
    sign: sign?.value ?? currency,
    decimals: amounts.resolvedOptions().minimumFractionDigits ?? 2,
  };
}

/**
 * How a workbook shows a field's numbers as the grid does: a duration in
 * hours, a percentage, an amount with its currency. Nothing for a field that
 * asks for no format of its own.
 */
export function writtenNumbers(
  column: Pick<EngineColumn, "fieldType" | "config"> & { duration?: string },
): WrittenNumbers | undefined {
  const typed = column.fieldType === "duration";
  const duration =
    column.duration ??
    (typed ? (column.config.durationFormat ?? "h:mm") : undefined);
  if (duration) {
    const written: WrittenNumbers = {
      // A workbook has no count of days past a month: the hours add up.
      format: duration === "h:mm:ss" ? "[h]:mm:ss" : "[h]:mm",
      cell: (value) => value / DAY_SECONDS,
    };
    // A spreadsheet that saves as CSV writes what it shows: 45 seconds would
    // be gone. A computed mean is for reading, and no import takes one.
    if (typed) {
      written.finer = (value) => {
        if (!Number.isInteger(value)) return "[h]:mm:ss.000";
        return value % 60 === 0 ? undefined : "[h]:mm:ss";
      };
    }
    return written;
  }
  const asked = column.config.number;
  if (!asked) return undefined;
  const { precision } = asked;
  const whole = asked.thousands === false ? "0" : "#,##0";
  /** The decimals asked for; else those the grid shows, `least` always. */
  const places = (least: number) => {
    // Without one always there, `#` alone would leave `12.` of a whole number.
    if ((precision ?? least) === 0) return whole;
    return precision === undefined
      ? `${whole}.${"0".repeat(least)}${"#".repeat(10 - least)}`
      : `${whole}.${"0".repeat(precision)}`;
  };
  if (asked.style === "percent") {
    return { format: `${places(1)}%`, cell: (value) => shifted(value, -2) };
  }
  const same = (value: number) => value;
  if (asked.style === "currency") {
    const { sign, decimals } = currencyOf(asked.currency ?? "EUR");
    return { format: `${places(decimals)}\\ [$${sign}]`, cell: same };
  }
  return precision === undefined
    ? undefined
    : { format: places(precision), cell: same };
}
