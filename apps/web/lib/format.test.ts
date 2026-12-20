import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attachmentList,
  cellDisplay,
  formatAggregate,
  formatAgo,
  formatClock,
  formatDate,
  formatDay,
  formatInstant,
  formatNumber,
  intlLocale,
  isLinkArray,
  toWriteValue,
  formatSpan,
} from "./format";

const NOW = Date.parse("2026-03-17T12:00:00Z");

describe("formatAgo", () => {
  it("says how long ago, in the largest unit that fits", () => {
    expect(formatAgo("2026-03-17T11:59:50Z", "en", NOW)).toBe("now");
    expect(formatAgo("2026-03-17T11:40:00Z", "en", NOW)).toBe("20 minutes ago");
    expect(formatAgo("2026-03-17T10:00:00Z", "en", NOW)).toBe("2 hours ago");
    expect(formatAgo("2026-03-16T09:00:00Z", "en", NOW)).toBe("yesterday");
    expect(formatAgo("2026-03-17T10:00:00Z", "fr", NOW)).toBe(
      "il y a 2 heures",
    );
  });

  it("gives back what is not an instant", () => {
    expect(formatAgo("not a date", "en", NOW)).toBe("not a date");
  });
});

// An evening of November where the test runs, whatever its time zone.
const EVENING = new Date(2026, 10, 19, 20, 56, 18);

describe("an instant, written for a person", () => {
  it("puts the day first and counts 24 hours, in English and in French", () => {
    expect(formatInstant(EVENING, "en")).toBe("19/11/2026, 20:56:18");
    expect(formatInstant(EVENING, "fr")).toBe("19/11/2026 20:56:18");
    expect(formatDay(EVENING, "en")).toBe("19/11/2026");
    expect(formatClock(EVENING, "en")).toBe("20:56");
    expect(formatClock(EVENING, "fr")).toBe("20:56");
  });

  it("never follows a language the app does not speak into its habits", () => {
    // Month first and a clock of 12 hours, as `en-US` writes them, would
    // make the same instant read as another day.
    expect(intlLocale("en")).toBe("en-GB");
    expect(intlLocale("fr")).toBe("fr-FR");
    expect(intlLocale("de")).toBe("de-DE");
    expect(intlLocale("es")).toBe("es-ES");
    expect(intlLocale("pt")).toBe("pt-PT");
    expect(intlLocale("en-US")).toBe("en-GB");
    expect(intlLocale("xx")).toBe("en-GB");
    expect(formatDay(new Date(2026, 3, 3), "en-US")).toBe("03/04/2026");
    expect(formatDay(new Date(2026, 3, 3), "xx")).toBe("03/04/2026");
  });
});

describe("formatAggregate", () => {
  /** Intl parts a number with narrow and no-break spaces: read as one kind. */
  const plain = (text: string) => text.replace(/\s/g, " ");
  const euros = {
    kind: "number",
    config: { number: { style: "currency", currency: "EUR", precision: 2 } },
  } as const;
  const bare = { kind: "number", config: {} } as const;

  it("writes a sum, a mean, or an extreme of a field as the field is written", () => {
    expect(plain(formatAggregate("1234.5", "sum", euros, "fr"))).toBe(
      "1 234,50 €",
    );
    expect(formatAggregate("1234.5", "max", euros, "en")).toBe("€1,234.50");
  });

  it("writes a count or a share of a field of euros as a number, not as euros", () => {
    expect(formatAggregate(42, "count_filled", euros, "en")).toBe("42");
    expect(formatAggregate("87.5", "percent_filled", euros, "en")).toBe(
      "87.5 %",
    );
  });

  it("holds a field with no precision to the decimals it is given", () => {
    expect(formatAggregate("12.3333333333", "avg", bare, "en", 2)).toBe(
      "12.33",
    );
    expect(formatAggregate("1234", "sum", bare, "en", 2)).toBe("1,234");
    // A precision the field sets is the field's own.
    expect(formatAggregate("12.3333", "avg", euros, "en", 0)).toBe("€12.33");
  });

  it("writes a total of durations as a duration, and a count of them as a number", () => {
    const spent = {
      kind: "number",
      fieldType: "duration",
      config: { durationFormat: "h:mm:ss" },
    } as const;
    expect(formatAggregate("12600", "sum", spent, "en")).toBe("3:30:00");
    expect(formatAggregate("62.5", "avg", spent, "en", 2)).toBe("0:01:03");
    expect(formatAggregate(6, "count_filled", spent, "en")).toBe("6");
    // Those a lookup or a rollup brings, in their own field's format.
    const brought = { kind: "number", config: {}, duration: "h:mm" } as const;
    expect(formatAggregate("12600", "max", brought, "en")).toBe("3:30");
  });

  it("writes a number without its field, and a dash for no value", () => {
    expect(formatAggregate("1234.5", "sum", undefined, "en")).toBe("1,234.5");
    expect(formatAggregate(null, "sum", euros, "en")).toBe("—");
  });

  it("writes the earliest and the latest as dates", () => {
    const day = { kind: "date", config: {} } as const;
    expect(formatAggregate("2026-04-03", "earliest", day, "en")).toMatch(
      /^03\/04\/2026$/,
    );
    // An instant's with its time, where the reader is.
    const instant = { kind: "datetime", config: {} } as const;
    expect(
      formatAggregate("2026-04-03T12:05:00Z", "latest", instant, "en"),
    ).toMatch(/^0[34]\/04\/2026, \d\d:\d5$/);
    // A text that is no number is written as it is.
    expect(formatAggregate("Alpha", "sum", bare, "en")).toBe("Alpha");
  });

  it("writes a span of days to a tenth, and a count whole", () => {
    const day = { kind: "date", config: {} } as const;
    expect(formatAggregate("3.24", "date_range_days", day, "en")).toBe("3.2");
    expect(formatAggregate("3.7", "count_unique", day, "en")).toBe("4");
  });
});

describe("a duration of days", () => {
  const field = {
    fieldType: "duration",
    config: { durationFormat: "d h:mm" },
  } as never;

  it("writes its unit in the reader's language", () => {
    expect(cellDisplay(90_060, field, "en", new Map())).toBe("1d 1:01");
    expect(cellDisplay(90_060, field, "fr", new Map())).toBe("1j 1:01");
  });
});

describe("a date written relative to today", () => {
  const relative = { format: "relative" };
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts the reader's days, whatever the hour", () => {
    // An evening where the test runs: past noon in UTC, a date's midnight
    // in UTC is more than half a day away.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 7, 21, 0));
    expect(formatDate("2026-12-07", "en", relative)).toBe("today");
    expect(formatDate("2026-12-08", "en", relative)).toBe("tomorrow");
    expect(formatDate("2026-12-06", "en", relative)).toBe("yesterday");
    expect(formatDate("2026-12-10", "en", relative)).toBe("in 3 days");
    expect(formatDate("2026-12-07", "fr", relative)).toBe("aujourd’hui");
    // In the morning too.
    vi.setSystemTime(new Date(2026, 11, 7, 1, 0));
    expect(formatDate("2026-12-07", "en", relative)).toBe("today");
    expect(formatDate("2026-12-08", "en", relative)).toBe("tomorrow");
  });

  it("counts an instant's day where it is shown", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Last night at eleven, read this morning at eight: yesterday.
    vi.setSystemTime(new Date(2026, 11, 8, 8, 0));
    const lastNight = new Date(2026, 11, 7, 23, 0).toISOString();
    expect(formatDate(lastNight, "en", relative, true)).toBe("yesterday");
    // Its field's zone says which day it is: noon in UTC is already the
    // next day in Auckland, and ten o'clock still the one before.
    vi.setSystemTime(new Date("2026-12-07T12:00:00Z"));
    expect(
      formatDate(
        "2026-12-07T10:00:00Z",
        "en",
        { format: "relative", timeZone: "Pacific/Auckland" },
        true,
      ),
    ).toBe("yesterday");
    expect(
      formatDate(
        "2026-12-07T10:00:00Z",
        "en",
        { format: "relative", timeZone: "UTC" },
        true,
      ),
    ).toBe("today");
  });
});

describe("a number, written", () => {
  const plain = (text: string) => text.replace(/\s/g, " ");

  it("groups its thousands and keeps its decimals, to ten unless said", () => {
    expect(formatNumber("1234.5", "en")).toBe("1,234.5");
    expect(plain(formatNumber("1234.5", "fr"))).toBe("1 234,5");
    expect(formatNumber("1234.5", "en", { thousands: false })).toBe("1234.5");
    expect(formatNumber("1.123456789012", "en")).toBe("1.123456789");
    expect(formatNumber("1.123456789012", "en", { maxDecimals: 2 })).toBe(
      "1.12",
    );
    expect(formatNumber(2, "en", { precision: 2 })).toBe("2.00");
    expect(formatNumber("2.567", "en", { precision: 1 })).toBe("2.6");
  });

  it("writes a decimal string exactly, past what a float holds", () => {
    expect(formatNumber("12345678901234567.25", "en")).toBe(
      "12,345,678,901,234,567.25",
    );
  });

  it("writes a share with its sign, and a currency, euros unless said", () => {
    expect(formatNumber("12.5", "en", { style: "percent" })).toBe("12.5 %");
    expect(
      formatNumber("1234.5", "en", { style: "currency", currency: "EUR" }),
    ).toBe("€1,234.50");
    expect(formatNumber(3, "en", { style: "currency" })).toBe("€3.00");
    expect(
      plain(formatNumber(3, "fr", { style: "currency", currency: "USD" })),
    ).toBe("3,00 $US");
    // A code no currency has: the number alone, never a broken cell.
    expect(formatNumber(3, "en", { style: "currency", currency: "NOPE" })).toBe(
      "3",
    );
  });
});

describe("a date, written in its field's format", () => {
  it("writes a day in each format, and gives back what is no date", () => {
    expect(formatDate("2026-04-03", "en")).toBe("03/04/2026");
    expect(formatDate("2026-04-03", "en", { format: "eu" })).toBe("03/04/2026");
    expect(formatDate("2026-04-03", "en", { format: "us" })).toBe("04/03/2026");
    expect(formatDate("2026-04-03", "en", { format: "iso" })).toBe(
      "2026-04-03",
    );
    expect(formatDate("2026-04-03", "en", { format: "long" })).toBe(
      "3 April 2026",
    );
    expect(formatDate("2026-04-03", "fr", { format: "long" })).toBe(
      "3 avril 2026",
    );
    // A format the app does not know is written as the default.
    expect(formatDate("2026-04-03", "en", { format: "other" })).toBe(
      "03/04/2026",
    );
    // A day is the day it names, whatever its time and the reader's zone.
    expect(formatDate("2026-04-03T23:30:00Z", "en")).toBe("03/04/2026");
    expect(formatDate("2026-04-03T23:30:00Z", "en", { format: "iso" })).toBe(
      "2026-04-03",
    );
    expect(formatDate("someday", "en")).toBe("someday");
  });

  it("writes an instant with its time, in its field's zone", () => {
    const at = "2026-04-03T22:05:00Z";
    expect(formatDate(at, "en", { timeZone: "UTC" }, true)).toBe(
      "03/04/2026, 22:05",
    );
    expect(formatDate(at, "en", { timeZone: "Europe/Paris" }, true)).toBe(
      "04/04/2026, 00:05",
    );
    expect(
      formatDate(at, "en", { timeZone: "UTC", hour12: true }, true),
    ).toMatch(/^03\/04\/2026, 10:05\s?pm$/i);
    expect(formatDate(at, "en", { format: "us", timeZone: "UTC" }, true)).toBe(
      "04/03/2026, 22:05",
    );
    expect(formatDate("not an instant", "en", { timeZone: "UTC" }, true)).toBe(
      "not an instant",
    );
  });

  it("writes an ISO instant as ISO, its day in its field's zone", () => {
    const at = "2026-04-03T22:05:00Z";
    expect(formatDate(at, "en", { format: "iso", timeZone: "UTC" }, true)).toBe(
      "2026-04-03 22:05",
    );
    expect(
      formatDate(at, "fr", { format: "iso", timeZone: "Europe/Paris" }, true),
    ).toBe("2026-04-04 00:05");
    expect(
      formatDate(
        at,
        "en",
        { format: "iso", timeZone: "UTC", hour12: true },
        true,
      ),
    ).toMatch(/^2026-04-03 10:05\s?pm$/i);
  });
});

describe("how long ago, at its edges", () => {
  const ago = (seconds: number) =>
    formatAgo(new Date(NOW - seconds * 1000).toISOString(), "en", NOW);

  it("moves to the next unit where it fits", () => {
    expect(ago(44)).toBe("now");
    expect(ago(45)).toBe("1 minute ago");
    expect(ago(3_599)).toBe("60 minutes ago");
    expect(ago(3_600)).toBe("1 hour ago");
    expect(ago(86_399)).toBe("24 hours ago");
    expect(ago(86_400)).toBe("yesterday");
    expect(ago(-7_200)).toBe("in 2 hours");
  });
});

describe("the text of a cell", () => {
  const people = new Map([
    ["u1", { id: "u1", displayName: "Ada" }],
    ["u2", { id: "u2", displayName: "Grace" }],
  ]) as never;
  const column = (fields: Record<string, unknown>) =>
    ({ kind: "text", fieldType: "text", config: {}, ...fields }) as never;
  const text = (value: unknown, fields: Record<string, unknown> = {}) =>
    cellDisplay(value, column(fields), "en", people);

  it("is empty for no value", () => {
    expect(text(null)).toBe("");
    expect(text(undefined)).toBe("");
    expect(text("")).toBe("");
    expect(text(0, { kind: "number", fieldType: "number" })).toBe("0");
    expect(text(false, { kind: "boolean", fieldType: "checkbox" })).toBe("");
  });

  it("writes a link's rows by their labels", () => {
    expect(
      text(
        [
          { id: "1", label: "Alpha" },
          { id: "2", label: "Bravo" },
        ],
        { fieldType: "link" },
      ),
    ).toBe("Alpha, Bravo");
  });

  it("writes people by their names, and one it does not know as such", () => {
    const holds = "people" as const;
    expect(text(["u1", "u2"], { fieldType: "user", holds })).toBe("Ada, Grace");
    expect(text("u2", { fieldType: "created_by", holds })).toBe("Grace");
    expect(text("u9", { fieldType: "last_modified_by", holds })).toBe("?");
    // Those a lookup brings, each row's joined, and a rollup's, in one text.
    expect(text(["u1, u2", "u2"], { fieldType: "lookup", holds })).toBe(
      "Ada, Grace, Grace",
    );
    expect(text("u2, u1", { fieldType: "rollup", holds })).toBe("Grace, Ada");
    // The same ids in a text field are text.
    expect(text("u1")).toBe("u1");
  });

  it("writes a duration in its field's format", () => {
    const duration = (seconds: unknown, durationFormat?: string) =>
      text(seconds, {
        kind: "number",
        fieldType: "duration",
        config: durationFormat ? { durationFormat } : {},
      });
    expect(duration(90_060)).toBe("25:01");
    expect(duration(3_725, "h:mm:ss")).toBe("1:02:05");
    expect(duration(3_660, "d h:mm")).toBe("1:01");
    expect(duration(176_460, "d h:mm")).toBe("2d 1:01");
    expect(duration(-30)).toBe("0:00");
    expect(duration(59.6)).toBe("0:01");
  });

  it("writes a lookup's durations in their field's format, or as they are", () => {
    expect(text(["3600", 60], { duration: "h:mm" })).toBe("1:00, 0:01");
    expect(text(5_400, { duration: "h:mm:ss" })).toBe("1:30:00");
    expect(text(["3600", "soon"], { duration: "h:mm" })).toBe("3600, soon");
  });

  it("writes a document, a place, and files", () => {
    expect(text({ a: 1 }, { fieldType: "json" })).toBe('{"a": 1}');
    expect(text("48.85,2.35", { fieldType: "place" })).toBe("48.85, 2.35");
    expect(text("48.85,2.35")).toBe("48.85,2.35");
    const files = [{ key: "k1", filename: "plan.pdf" }, "k2", { name: "no" }];
    // Its own, or those a lookup brings.
    for (const fieldType of ["attachment", "lookup"]) {
      expect(text(files, { fieldType, holds: "files" })).toBe("plan.pdf, k2");
    }
  });

  it("writes the items of a list each as its kind, without empty ones", () => {
    expect(text([1234.5, "2.5", null], { kind: "array", elem: "number" })).toBe(
      "1,234.5, 2.5",
    );
    expect(text(["2.5", "x"], { kind: "array", elem: "text" })).toBe("2.5, x");
    expect(
      text(["2026-04-03", "2026-04-04"], { kind: "array", elem: "date" }),
    ).toBe("03/04/2026, 04/04/2026");
    expect(
      text(["2026-04-03"], {
        kind: "array",
        elem: "date",
        config: { date: { format: "iso" } },
      }),
    ).toBe("2026-04-03");
    expect(text(["2026-04-03"], { kind: "array", elem: "text" })).toBe(
      "2026-04-03",
    );
  });

  it("writes a number in its field's format, and only a number field's", () => {
    const euros = { number: { style: "currency", precision: 2 } };
    expect(
      text("1234.5", { kind: "number", fieldType: "number", config: euros }),
    ).toBe("€1,234.50");
    expect(text(1234.5, { config: euros })).toBe("1,234.5");
    expect(text("1234.5")).toBe("1234.5");
  });

  it("writes a check, a day, and an instant", () => {
    expect(text(true, { kind: "boolean", fieldType: "checkbox" })).toBe("✓");
    expect(
      text("2026-04-03", {
        kind: "date",
        fieldType: "date",
        config: { date: { format: "long" } },
      }),
    ).toBe("3 April 2026");
    expect(
      text("2026-04-03T22:05:00Z", {
        kind: "datetime",
        fieldType: "datetime",
        config: { date: { timeZone: "UTC" } },
      }),
    ).toBe("03/04/2026, 22:05");
    expect(text("2026-04-03", { kind: "text" })).toBe("2026-04-03");
  });
});

describe("a value as it is written back", () => {
  it("gives files by their keys, lists as text, and nothing for an object", () => {
    expect(toWriteValue("text", undefined)).toBeNull();
    expect(toWriteValue("text", null)).toBeNull();
    expect(
      toWriteValue("attachment", [{ key: "k1", filename: "a.pdf" }, "k2"]),
    ).toEqual(["k1", "k2"]);
    expect(toWriteValue("multi_select", ["a", 2])).toEqual(["a", "2"]);
    expect(toWriteValue("text", "a")).toBe("a");
    expect(toWriteValue("number", 0)).toBe(0);
    expect(toWriteValue("checkbox", false)).toBe(false);
    expect(toWriteValue("json", { a: 1 })).toBeNull();
  });

  it("reads files from what a cell holds, and nothing from what is not a list", () => {
    expect(attachmentList("k1")).toEqual([]);
    expect(attachmentList(["k1"])).toEqual([
      {
        key: "k1",
        filename: "k1",
        mime: "application/octet-stream",
        size: 0,
        width: null,
        height: null,
        thumb: false,
      },
    ]);
    expect(attachmentList([null, 3, { key: 4 }, { key: "k2" }])).toEqual([
      { key: "k2" },
    ]);
  });

  it("tells a link's rows from other lists", () => {
    expect(isLinkArray([{ id: "1", label: "A" }])).toBe(true);
    expect(isLinkArray([])).toBe(true);
    expect(isLinkArray([{ id: "1" }])).toBe(false);
    expect(isLinkArray([null])).toBe(false);
    expect(isLinkArray("A")).toBe(false);
  });
});

describe("a length of time said whole", () => {
  it("takes the longest unit without a rest, in the reader's language", () => {
    expect(formatSpan(86_400_000, "en")).toBe("1 day");
    expect(formatSpan(43_200_000, "en")).toBe("12 hours");
    expect(formatSpan(90_000, "en")).toBe("90 seconds");
    expect(formatSpan(250, "en")).toBe("250 milliseconds");
    expect(formatSpan(1500, "en")).toBe("1,500 milliseconds");
    expect(formatSpan(0, "en")).toBe("0 milliseconds");
    expect(formatSpan(600_000, "fr").replace(/\s/gu, " ")).toBe("10 minutes");
    expect(formatSpan(259_200_000, "de").replace(/\s/gu, " ")).toBe("3 Tage");
  });
});
