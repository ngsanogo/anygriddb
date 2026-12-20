import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attachmentList,
  cellDisplay,
  formatDate,
  formatNumber,
  isLinkArray,
} from "./cell-display";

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

  it("writes a lookup's numbers in its target's format, unless it has one", () => {
    const euros = { style: "currency", currency: "EUR" };
    expect(
      text([1250.5, "80"], {
        kind: "array",
        elem: "number",
        numberFormat: euros,
      }),
    ).toBe("€1,250.50, €80.00");
    expect(
      text("20", { kind: "number", numberFormat: { style: "percent" } }),
    ).toBe("20 %");
    // Its own format, set through the API, is the one it asked for.
    expect(
      text(1250.5, {
        kind: "number",
        config: { number: { precision: 0 } },
        numberFormat: euros,
      }),
    ).toBe("1,251");
    expect(text(1250.5, { kind: "number", numberFormat: null })).toBe(
      "1,250.5",
    );
  });

  it("writes a lookup's dates and instants as its target does", () => {
    const iso = { format: "iso", timeZone: "Asia/Tokyo" };
    expect(
      text(["2026-04-03"], { kind: "array", elem: "date", dateFormat: iso }),
    ).toBe("2026-04-03");
    // An instant, where its field is kept: 22:45 in Tokyo.
    expect(
      text(["2026-12-07T13:45:00.000Z"], {
        kind: "array",
        elem: "datetime",
        dateFormat: iso,
      }),
    ).toMatch(/^2026-12-07.*22:45$/);
    expect(
      text("2026-04-03", { kind: "date", dateFormat: { format: "long" } }),
    ).toBe("3 April 2026");
    // Its own format, where it has one, is the one it shows.
    expect(
      text(["2026-04-03"], {
        kind: "array",
        elem: "date",
        config: { date: { format: "us" } },
        dateFormat: iso,
      }),
    ).toBe("04/03/2026");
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
    // Each box said, the empty ones too, in the reader's language.
    expect(text([true, false, true], { kind: "array", elem: "boolean" })).toBe(
      "Yes, No, Yes",
    );
    expect(
      cellDisplay(
        [false],
        column({ kind: "array", elem: "boolean" }),
        "fr",
        people,
      ),
    ).toBe("Non");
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

describe("what a cell holds", () => {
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
