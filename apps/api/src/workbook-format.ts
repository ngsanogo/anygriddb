/** What a number format shows of the number in its cell, beside a number. */
type Shown =
  /** A time of day, or hours past a day's: `08:30`, `26:15`. */
  | { as: "clock" }
  /** Hours counted whole, however many days they make: `[h]:mm`. */
  | { as: "elapsed" }
  /** Digits to a fixed count, as a code has and no quantity: `00000`. */
  | { as: "code"; pattern: string };

const DAY_MS = 86_400_000;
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
  if (/\[(h+|m+|s+)\]/.test(symbols)) return { as: "elapsed" };
  // A place for a digit, but a second's tenths, is a number's: `0.00 CHF`.
  const plain = symbols.replaceAll(/\[[^[\]]*\]|am\/pm|a\/p|\.0+/g, "");
  return /[hs]/.test(plain) && !/[ydbeg0#?]/.test(plain)
    ? { as: "clock" }
    : undefined;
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

function clockText(days: number, hourDigits: number): string {
  const seconds = Math.round(Math.abs(days) * 86_400);
  const two = (part: number) => String(part).padStart(2, "0");
  const hours = String(Math.floor(seconds / 3600)).padStart(hourDigits, "0");
  const minutes = two(Math.floor(seconds / 60) % 60);
  const rest = seconds % 60;
  return `${days < 0 ? "-" : ""}${hours}:${minutes}${rest > 0 ? `:${two(rest)}` : ""}`;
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
   * shows a time alone or a code; nothing where the value says it by itself.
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
    const days =
      typeof value === "number"
        ? value
        : (value.getTime() - this.start) / DAY_MS;
    if (!Number.isFinite(days)) return undefined;
    if (shown.as === "clock" && Math.abs(days) >= YEAR) return undefined;
    return {
      text: clockText(days, shown.as === "clock" ? 2 : 1),
      clock: true,
    };
  }
}
