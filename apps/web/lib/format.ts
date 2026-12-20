import {
  cellText,
  intlTag,
  isDecimalString,
  jsonCellText,
  keysIn,
  type Locale,
} from "@anygriddb/core";
import type { CatalogColumn, Collaborator } from "./types";

const DATE_STYLES: Record<string, Intl.DateTimeFormatOptions> = {
  eu: { year: "numeric", month: "2-digit", day: "2-digit" },
  us: { year: "numeric", month: "2-digit", day: "2-digit" },
  long: { year: "numeric", month: "long", day: "numeric" },
};

/**
 * The tag dates and numbers are written in, for the language the app is
 * read in: the day first and a clock of 24 hours, in English as in every
 * other language it speaks. Said in one place, so that an instant reads
 * the same on every screen: left to the browser, one screen wrote
 * `11/19/2026, 8:56 PM` and the next `19/11/2026, 20:56`, and the third
 * of April could be read as the fourth of March. A language the app does
 * not speak stays on the English tag.
 */
export function intlLocale(language: string): string {
  return intlTag(language);
}

function localeTag(locale: Locale, format?: string): string {
  if (format === "us") return "en-US";
  if (format === "eu") return "fr-FR";
  return intlLocale(locale);
}

type Instant = string | number | Date;

/** An instant where the reader is: its day and its time, to the second. */
export function formatInstant(value: Instant, language: string): string {
  return new Date(value).toLocaleString(intlLocale(language));
}

/** The day of an instant, where the reader is. */
export function formatDay(value: Instant, language: string): string {
  return new Date(value).toLocaleDateString(intlLocale(language));
}

/** The time of an instant where the reader is, to the minute. */
export function formatClock(value: Instant, language: string): string {
  return new Date(value).toLocaleTimeString(intlLocale(language), {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Intl formats a decimal string exactly, digit by digit. */
function numeric(value: number | string): number | Intl.StringNumericLiteral {
  return typeof value === "string"
    ? (value as Intl.StringNumericLiteral)
    : value;
}

/**
 * Formats a number for display. A decimal string is formatted exactly:
 * Intl reads it as written, without going through a float (ADR 0023).
 */
export type NumberFormat = {
  precision?: number;
  style?: "decimal" | "percent" | "currency";
  currency?: string;
  thousands?: boolean;
  /** The most decimals shown where no precision is set: 10 unless said. */
  maxDecimals?: number;
};

export function formatNumber(
  value: number | string,
  locale: Locale,
  format?: NumberFormat,
): string {
  const style = format?.style ?? "decimal";
  const options: Intl.NumberFormatOptions = {
    useGrouping: format?.thousands ?? true,
  };
  if (format?.precision !== undefined) {
    options.minimumFractionDigits = format.precision;
    options.maximumFractionDigits = format.precision;
  } else {
    options.maximumFractionDigits = format?.maxDecimals ?? 10;
  }
  if (style === "percent") {
    return `${new Intl.NumberFormat(localeTag(locale), options).format(numeric(value))} %`;
  }
  if (style === "currency") {
    try {
      return new Intl.NumberFormat(localeTag(locale), {
        ...options,
        style: "currency",
        currency: format?.currency ?? "EUR",
      }).format(numeric(value));
    } catch {
      return new Intl.NumberFormat(localeTag(locale), options).format(
        numeric(value),
      );
    }
  }
  return new Intl.NumberFormat(localeTag(locale), options).format(
    numeric(value),
  );
}

/** Aggregates whose result is a value of the field: written as the field is. */
const VALUE_AGGREGATES = new Set([
  "sum",
  "avg",
  "median",
  "min",
  "max",
  "std_dev",
]);

/** What writing an aggregate asks of the field it was taken over. */
type MeasuredColumn = Pick<CatalogColumn, "kind" | "config"> &
  Partial<Pick<CatalogColumn, "fieldType" | "duration">>;

/** The format a field's numbers are written in, if it sets one. */
export function numberFormatOf(
  column: Pick<CatalogColumn, "config"> | undefined,
): NumberFormat | undefined {
  return column?.config.number;
}

/**
 * How a field writes its durations, when they are what it holds: its own
 * values, or those a lookup or a rollup brings.
 */
export function durationFormatOf(
  column: MeasuredColumn | undefined,
): string | undefined {
  if (column?.duration) return column.duration;
  return column?.fieldType === "duration"
    ? (column.config.durationFormat ?? "h:mm")
    : undefined;
}

/**
 * Whether an aggregate of a field is written in the field's format: a sum
 * of euros is euros, a count of them is a number.
 */
export function aggregateKeepsFormat(fn: string): boolean {
  return VALUE_AGGREGATES.has(fn);
}

/**
 * An aggregate as people read it, in a grid's footer and on a dashboard:
 * a value of the field in the field's format, a share as a percentage, a
 * count as a whole number, a date as a date. `maxDecimals` holds a value
 * whose field sets no precision to so many decimals.
 */
export function formatAggregate(
  value: unknown,
  fn: string,
  column: MeasuredColumn | undefined,
  locale: Locale,
  maxDecimals?: number,
): string {
  if (value === null || value === undefined) return "—";
  // Sums, means, and extremes of exact numbers come as decimal text.
  if (typeof value === "number" || isDecimalString(value)) {
    if (fn.startsWith("percent"))
      return `${formatNumber(value, locale, { precision: 1 })} %`;
    if (aggregateKeepsFormat(fn)) {
      const duration = durationFormatOf(column);
      if (duration) return formatDuration(Number(value), locale, duration);
      const format = numberFormatOf(column);
      return formatNumber(
        value,
        locale,
        maxDecimals === undefined ? format : { ...format, maxDecimals },
      );
    }
    return formatNumber(value, locale, {
      precision: fn === "date_range_days" ? 1 : 0,
    });
  }
  if (typeof value === "string" && (fn === "earliest" || fn === "latest")) {
    return formatDate(value, locale, undefined, column?.kind === "datetime");
  }
  return cellText(value);
}

/** The day an instant falls on in a zone (the reader's when none). */
function dayIn(
  at: Date,
  timeZone: string | undefined,
): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value);
  return { year: part("year"), month: part("month"), day: part("day") };
}

/** That day, counted in days: two of them are as many days apart. */
function dayNumber(at: Date, timeZone: string | undefined): number {
  const { year, month, day } = dayIn(at, timeZone);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

export function formatDate(
  value: string,
  locale: Locale,
  format?: { format?: string; hour12?: boolean; timeZone?: string },
  withTime = false,
): string {
  if (format?.format === "iso" && !withTime) {
    return value.slice(0, 10);
  }
  const date = withTime
    ? new Date(value)
    : new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  if (format?.format === "relative") {
    // Days of the calendar, not spans of 24 hours: a date is the day it
    // names, an instant the day it falls on where it is shown, and both
    // are counted from the reader's today there.
    const zone = withTime ? format.timeZone : undefined;
    const days =
      dayNumber(date, withTime ? zone : "UTC") - dayNumber(new Date(), zone);
    return new Intl.RelativeTimeFormat(localeTag(locale), {
      numeric: "auto",
    }).format(days, "day");
  }
  if (format?.format === "iso") {
    // With its time, in the field's zone: the day as ISO writes it, the
    // time as every other format does.
    const { year, month, day } = dayIn(date, format.timeZone);
    const two = (part: number) => String(part).padStart(2, "0");
    const time = new Intl.DateTimeFormat(localeTag(locale), {
      timeZone: format.timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: format.hour12 ?? false,
    }).format(date);
    return `${String(year).padStart(4, "0")}-${two(month)}-${two(day)} ${time}`;
  }
  const options: Intl.DateTimeFormatOptions = {
    ...(DATE_STYLES[format?.format ?? "eu"] ?? DATE_STYLES.eu),
    timeZone: withTime ? format?.timeZone : "UTC",
  };
  if (withTime) {
    options.hour = "2-digit";
    options.minute = "2-digit";
    options.hour12 = format?.hour12 ?? false;
  }
  return new Intl.DateTimeFormat(
    localeTag(locale, format?.format),
    options,
  ).format(date);
}

/**
 * How long ago an instant was, in the largest unit that fits: now, then
 * minutes, hours, and days ("yesterday" past a day).
 */
export function formatAgo(
  value: string,
  locale: Locale,
  now: number = Date.now(),
): string {
  const at = new Date(value).getTime();
  if (Number.isNaN(at)) return value;
  const seconds = Math.round((at - now) / 1000);
  const format = new Intl.RelativeTimeFormat(localeTag(locale), {
    numeric: "auto",
  });
  const size = Math.abs(seconds);
  if (size < 45) return format.format(0, "second");
  if (size < 3_600) return format.format(Math.round(seconds / 60), "minute");
  if (size < 86_400) return format.format(Math.round(seconds / 3_600), "hour");
  return format.format(Math.round(seconds / 86_400), "day");
}

/** One letter for a day in a duration, as each language abbreviates it. */
const DAY_MARK: Record<Locale, string> = {
  en: "d",
  fr: "j",
  de: "T",
  es: "d",
  pt: "d",
};

export function formatDuration(
  seconds: number,
  locale: Locale,
  format = "h:mm",
): string {
  const total = Math.max(0, Math.round(seconds));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor(
    (format === "d h:mm" ? total % 86_400 : total) / 3600,
  );
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const two = (value: number) => String(value).padStart(2, "0");
  if (format === "h:mm:ss") return `${hours}:${two(minutes)}:${two(rest)}`;
  if (format === "d h:mm")
    return days > 0
      ? `${days}${DAY_MARK[locale]} ${hours}:${two(minutes)}`
      : `${hours}:${two(minutes)}`;
  return `${hours}:${two(minutes)}`;
}

const SPANS = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
  ["second", 1000],
  ["millisecond", 1],
] as const;

/**
 * A length of time said whole, in the longest unit that takes it without a
 * rest: "24 hours" would be "1 day", and 90,000 ms are "90 seconds".
 */
export function formatSpan(milliseconds: number, language: string): string {
  const [unit, length] =
    SPANS.find(
      ([, size]) => milliseconds >= size && milliseconds % size === 0,
    ) ?? (["millisecond", 1] as const);
  return new Intl.NumberFormat(intlLocale(language), {
    style: "unit",
    unit,
    unitDisplay: "long",
  }).format(milliseconds / length);
}

/** A row a link cell names, as a read gives it. */
export type LinkValue = { id: string; label: string };

export function isLinkArray(value: unknown): value is LinkValue[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item && typeof item === "object" && "id" in item && "label" in item,
    )
  );
}

/** The names of the people a value holds, "?" for one who is not known. */
export function peopleNames(
  value: unknown,
  people: ReadonlyMap<string, Pick<Collaborator, "displayName">>,
): string[] {
  return keysIn(value).map((id) => people.get(id)?.displayName ?? "?");
}

/** Plain text of a cell, as shown and as copied to the clipboard. */
export function cellDisplay(
  value: unknown,
  column: CatalogColumn,
  locale: Locale,
  people: ReadonlyMap<string, Collaborator>,
): string {
  if (value === null || value === undefined || value === "") {
    return "";
  }
  const config = column.config as Record<string, unknown> & {
    number?: Parameters<typeof formatNumber>[2];
    date?: Parameters<typeof formatDate>[2];
    durationFormat?: string;
  };
  const kind = column.kind;
  if (isLinkArray(value)) {
    return value.map((item) => item.label).join(", ");
  }
  if (column.holds === "people") {
    return peopleNames(value, people).join(", ");
  }
  if (column.fieldType === "duration" && typeof value === "number") {
    return formatDuration(value, locale, config.durationFormat);
  }
  // A row's history holds a document as the object or the list it is.
  if (column.fieldType === "json") {
    return jsonCellText(value);
  }
  // A place is kept without a space; it is read more easily with one.
  if (column.fieldType === "place" && typeof value === "string") {
    return value.replace(",", ", ");
  }
  // A lookup's or a rollup's durations, in their field's format.
  const asSeconds = (item: unknown) =>
    typeof item === "number"
      ? item
      : isDecimalString(item)
        ? Number(item)
        : undefined;
  if (column.duration) {
    const items = Array.isArray(value) ? value : [value];
    const seconds = items.map(asSeconds);
    if (seconds.every((item) => item !== undefined)) {
      return seconds
        .map((item) =>
          formatDuration(item, locale, column.duration ?? undefined),
        )
        .join(", ");
    }
  }
  if (column.holds === "files" && Array.isArray(value)) {
    return attachmentList(value)
      .map((item) => item.filename)
      .join(", ");
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (
          typeof item === "number" ||
          (column.elem === "number" && isDecimalString(item))
        )
          return formatNumber(item, locale, config.number);
        if (typeof item === "string" && column.elem === "date")
          return formatDate(item, locale, config.date);
        return item === null ? "" : String(item);
      })
      .filter((item) => item !== "")
      .join(", ");
  }
  if (
    typeof value === "number" ||
    (kind === "number" && isDecimalString(value))
  ) {
    return formatNumber(
      value,
      locale,
      kind === "number" ? config.number : undefined,
    );
  }
  if (typeof value === "boolean") {
    return value ? "✓" : "";
  }
  if (typeof value === "string" && kind === "date") {
    return formatDate(value, locale, config.date);
  }
  if (typeof value === "string" && kind === "datetime") {
    return formatDate(value, locale, config.date, true);
  }
  return cellText(value);
}

export type AttachmentValue = {
  key: string;
  filename: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  thumb: boolean;
};

export function attachmentList(value: unknown): AttachmentValue[] {
  if (!Array.isArray(value)) return [];
  return (value as unknown[]).flatMap((item) => {
    if (typeof item === "string") {
      return [
        {
          key: item,
          filename: item,
          mime: "application/octet-stream",
          size: 0,
          width: null,
          height: null,
          thumb: false,
        },
      ];
    }
    if (
      item &&
      typeof item === "object" &&
      "key" in item &&
      typeof item.key === "string"
    ) {
      return [item as AttachmentValue];
    }
    return [];
  });
}

/** Shape a value for writing: attachment objects become keys, links stay with setLinks. */
export function toWriteValue(
  fieldType: string,
  value: unknown,
): string | number | boolean | null | string[] {
  if (value === undefined || value === null) return null;
  if (fieldType === "attachment")
    return attachmentList(value).map((item) => item.key);
  if (Array.isArray(value)) return value.map(String);
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  )
    return value;
  return null;
}
