import { describe, expect, it } from "vitest";
import { fromDateValue, toDateValue } from "./dates";
import {
  readTypedDate,
  shownDate,
  typedDate,
  type TypedSegment,
} from "./typed-date";

const ZONE = "Europe/Paris";

const day = (d: number, m: number, y: number): TypedSegment[] => [
  { type: "day", value: d },
  { type: "month", value: m },
  { type: "year", value: y },
];
const at = (
  d: number,
  m: number,
  y: number,
  hour: number,
  minute: number,
): TypedSegment[] => [
  ...day(d, m, y),
  { type: "hour", value: hour },
  { type: "minute", value: minute },
];
const written = (segments: TypedSegment[], withTime = false) => {
  const typed = typedDate(segments, "typed", { withTime, zone: ZONE });
  return typed.state === "date"
    ? fromDateValue(typed.value, withTime)
    : typed.state;
};

describe("typedDate", () => {
  it("reads a day that exists", () => {
    expect(written(day(31, 3, 2026))).toBe("2026-03-31");
    expect(written(day(29, 2, 2028))).toBe("2028-02-29");
  });

  it("refuses a day its month does not have", () => {
    expect(written(day(31, 4, 2026))).toBe("impossible");
    expect(written(day(30, 2, 2026))).toBe("impossible");
    expect(written(day(29, 2, 2026))).toBe("impossible");
  });

  it("refuses a year short of its four digits, but the one already saved", () => {
    expect(written(day(5, 1, 27))).toBe("short-year");
    expect(written(day(5, 12, 7))).toBe("short-year");
    expect(written(day(5, 1, 999))).toBe("short-year");
    expect(written(day(5, 1, 1000))).toBe("1000-01-05");
    expect(written(at(5, 1, 271, 14, 30), true)).toBe("short-year");
    // The field holds what is typed as it is typed: that is no reason to
    // take it. What was saved is.
    const held = toDateValue("0812-01-06", false, ZONE);
    const reading = { withTime: false, zone: ZONE, held };
    expect(typedDate(day(6, 1, 812), "typed", reading).state).toBe(
      "short-year",
    );
    expect(
      typedDate(day(6, 1, 812), "typed", { ...reading, savedYear: 812 }),
    ).toMatchObject({ state: "date", value: held });
  });

  it("reads a time, in the field's zone", () => {
    expect(written(at(14, 3, 2026, 10, 30), true)).toBe(
      "2026-03-14T09:30:00.000Z",
    );
  });

  it("refuses an hour the clocks skip that day", () => {
    expect(written(at(29, 3, 2026, 2, 30), true)).toBe("impossible");
    expect(written(at(29, 3, 2026, 3, 30), true)).toBe(
      "2026-03-29T01:30:00.000Z",
    );
  });

  it("refuses a date and time whose day does not exist", () => {
    expect(written(at(31, 4, 2026, 10, 30), true)).toBe("impossible");
  });

  it("reads a twelve-hour clock with its period", () => {
    const afternoon: TypedSegment[] = [
      ...at(14, 3, 2026, 2, 30),
      { type: "dayPeriod", value: 1 },
    ];
    const midnight: TypedSegment[] = [
      ...at(14, 3, 2026, 12, 0),
      { type: "dayPeriod", value: 0 },
    ];
    expect(written(afternoon, true)).toBe("2026-03-14T13:30:00.000Z");
    expect(written(midnight, true)).toBe("2026-03-13T23:00:00.000Z");
  });

  it("says when nothing, or only a part, was typed", () => {
    const blank = day(1, 1, 2026).map((part) => ({ ...part, value: null }));
    expect(written(blank)).toBe("empty");
    expect(
      written([
        { type: "day", value: 12 },
        { type: "month", value: null },
        { type: "year", value: 2026 },
      ]),
    ).toBe("partial");
  });

  it("keeps the value held when the segments still say it", () => {
    // The second 02:30 of the night the clocks go back, seconds included.
    const held = toDateValue("2026-10-25T01:30:15Z", true, ZONE);
    const typed = typedDate(at(25, 10, 2026, 2, 30), "typed", {
      withTime: true,
      zone: ZONE,
      held,
    });
    expect(typed.state === "date" && fromDateValue(typed.value, true)).toBe(
      "2026-10-25T01:30:15.000Z",
    );
  });

  it("refuses a month past the twelfth, with or without a time", () => {
    expect(written(day(1, 13, 2026))).toBe("impossible");
    expect(written(at(1, 13, 2026, 10, 0), true)).toBe("impossible");
  });

  it("refuses the half hour a zone of half-hour clocks skips", () => {
    // Lord Howe Island moves its clocks from 02:00 to 02:30.
    const howe = (minute: number) => {
      const typed = typedDate(at(4, 10, 2026, 2, minute), "typed", {
        withTime: true,
        zone: "Australia/Lord_Howe",
      });
      return typed.state === "date"
        ? fromDateValue(typed.value, true)
        : typed.state;
    };
    expect(howe(15)).toBe("impossible");
    expect(howe(45)).toBe("2026-10-03T15:45:00.000Z");
  });

  it("gives a day without a time as a day", () => {
    const typed = typedDate(day(31, 3, 2026), "typed", {
      withTime: false,
      zone: ZONE,
    });
    expect(typed.state === "date" && "hour" in typed.value).toBe(false);
  });

  it("takes what was typed over a value held that says another day or time", () => {
    const held = toDateValue("2026-03-14T09:30:00Z", true, ZONE);
    const read = (segments: TypedSegment[]) => {
      const typed = typedDate(segments, "typed", {
        withTime: true,
        zone: ZONE,
        held,
      });
      return typed.state === "date" ? typed.value : null;
    };
    expect(read(at(14, 3, 2026, 10, 30))).toBe(held);
    for (const other of [
      at(15, 3, 2026, 10, 30),
      at(14, 4, 2026, 10, 30),
      at(14, 3, 2027, 10, 30),
      at(14, 3, 2026, 11, 30),
      at(14, 3, 2026, 10, 31),
    ]) {
      expect(read(other)).not.toBe(held);
    }
    // A day held is kept while the day typed is its own.
    const heldDay = toDateValue("2026-03-14", false, ZONE);
    const typedDay = typedDate(day(14, 3, 2026), "typed", {
      withTime: false,
      zone: ZONE,
      held: heldDay,
    });
    expect(typedDay.state === "date" && typedDay.value).toBe(heldDay);
  });

  it("reads nothing from a field whose parts it cannot read", () => {
    const reading = { withTime: false, zone: ZONE };
    expect(typedDate([], "", reading)).toEqual({ state: "unread" });
    expect(typedDate([{ type: "literal", value: null }], "/", reading)).toEqual(
      { state: "unread" },
    );
    expect(
      typedDate(
        [...day(1, 1, 2026), { type: "year", value: Number.NaN }],
        "",
        reading,
      ),
    ).toEqual({ state: "unread" });
    // What separates the parts is no part.
    expect(
      typedDate(
        [...day(31, 3, 2026), { type: "literal", value: null }],
        "31/03/2026",
        reading,
      ).state,
    ).toBe("date");
  });
});

describe("readTypedDate", () => {
  /** The attributes a date field's segments carry. */
  const field = (
    parts: Array<{ type: string; now?: number; blank?: boolean }>,
    text = "30/02/2026",
  ) =>
    ({
      textContent: `\u2066${text}\u2069`,
      querySelectorAll: () =>
        parts.map((part) => ({
          getAttribute: (name: string) =>
            name === "data-type"
              ? part.type
              : name === "aria-valuenow" && part.now !== undefined
                ? String(part.now)
                : null,
          hasAttribute: (name: string) =>
            name === "data-placeholder" && part.blank === true,
        })),
    }) as unknown as ParentNode;

  it("reads what the segments show, and its text", () => {
    const typed = readTypedDate(
      field([
        { type: "day", now: 30 },
        { type: "month", now: 2 },
        { type: "year", now: 2026 },
      ]),
      { withTime: false, zone: ZONE },
    );
    expect(typed).toEqual({ state: "impossible", text: "30/02/2026" });
  });

  it("takes a segment still blank for a value not typed", () => {
    const typed = readTypedDate(
      field([
        { type: "day", now: 12 },
        { type: "month", now: 3, blank: true },
        { type: "year", now: 2026 },
      ]),
      { withTime: false, zone: ZONE },
    );
    expect(typed.state).toBe("partial");
  });

  it("reads the field's text without the marks that keep it left to right", () => {
    expect(
      shownDate({ textContent: " \u206614/03/2026\u2069 " } as ParentNode),
    ).toBe("14/03/2026");
    expect(shownDate({ textContent: null } as ParentNode)).toBe("");
  });
});
