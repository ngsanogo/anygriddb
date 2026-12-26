import { EVENT_COLUMNS } from "@tableurdb/core";
import { describe, expect, it } from "vitest";
import { datesUntil, type EventRow, readCalendar } from "./calendar-file.js";

const UNTIL = "2027-06-30";

const PARIS = `BEGIN:VTIMEZONE
TZID:Heure de Paris
BEGIN:STANDARD
DTSTART:19701025T030000
RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:19700329T020000
RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
END:DAYLIGHT
END:VTIMEZONE`;

function calendar(...parts: string[]): string {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", ...parts, "END:VCALENDAR", ""]
    .join("\n")
    .replace(/\n/g, "\r\n");
}

function event(...lines: string[]): string {
  return ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\n");
}

type Read = Partial<Record<(typeof EVENT_COLUMNS)[number], string>>;

/** A row's cells by column, those left empty out. */
function named({ cells }: EventRow): Read {
  return Object.fromEntries(
    EVENT_COLUMNS.map((column, index) => [column, cells[index]]).filter(
      ([, cell]) => cell !== "",
    ),
  ) as Read;
}

function read(...parts: string[]): Read[] {
  return [...readCalendar(calendar(...parts), UNTIL).rows].map(named);
}

describe("an event of a calendar file", () => {
  it("is a row of what it says", () => {
    expect(
      read(
        event(
          "UID:42@example.org",
          "SUMMARY:Conseil\\, budget",
          "DTSTART:20270105T090000Z",
          "DTEND:20270105T103000Z",
          "LOCATION:Salle B",
          "DESCRIPTION:Ordre du jour\\nBudget",
          "STATUS:CONFIRMED",
          "ORGANIZER;CN=Ada:mailto:ada@example.org",
          "ATTENDEE;CN=Bob:mailto:bob@example.org",
          "ATTENDEE:mailto:carl@example.org",
          "CATEGORIES:Interne,Budget",
          "URL:https://example.org/42",
        ),
      ),
    ).toEqual([
      {
        title: "Conseil, budget",
        start: "2027-01-05T09:00:00Z",
        end: "2027-01-05T10:30:00Z",
        allDay: "false",
        location: "Salle B",
        description: "Ordre du jour\nBudget",
        status: "Confirmed",
        organizer: "Ada <ada@example.org>",
        attendees: "Bob <bob@example.org>, carl@example.org",
        categories: "Interne, Budget",
        link: "https://example.org/42",
        identifier: "42@example.org",
      },
    ]);
  });

  it("of whole days ends on its last one, which the format leaves out", () => {
    const days = (...lines: string[]) =>
      read(event("UID:a", ...lines)).map(({ start, end, allDay }) => [
        start,
        end,
        allDay,
      ]);
    expect(
      days("DTSTART;VALUE=DATE:20261224", "DTEND;VALUE=DATE:20261227"),
    ).toEqual([["2026-12-24", "2026-12-26", "true"]]);
    expect(days("DTSTART;VALUE=DATE:20261224")).toEqual([
      ["2026-12-24", "2026-12-24", "true"],
    ]);
    expect(days("DTSTART;VALUE=DATE:20261224", "DURATION:P2D")).toEqual([
      ["2026-12-24", "2026-12-25", "true"],
    ]);
    // An end that is the start, as some calendars write one day.
    expect(
      days("DTSTART;VALUE=DATE:20261224", "DTEND;VALUE=DATE:20261224"),
    ).toEqual([["2026-12-24", "2026-12-24", "true"]]);
  });

  it("starts at an instant, whatever names its zone", () => {
    const start = (line: string, ...zones: string[]) =>
      read(...zones, event("UID:a", line))[0]?.start;
    // A zone the file defines, under a name of its own, winter and summer.
    expect(start("DTSTART;TZID=Heure de Paris:20270105T090000", PARIS)).toBe(
      "2027-01-05T08:00:00Z",
    );
    expect(start("DTSTART;TZID=Heure de Paris:20270705T090000", PARIS)).toBe(
      "2027-07-05T07:00:00Z",
    );
    // One it only names, by its usual name.
    expect(start("DTSTART;TZID=America/New_York:20270105T090000")).toBe(
      "2027-01-05T14:00:00Z",
    );
    // No zone, or one nobody knows: the time as written, no zone claimed.
    expect(start("DTSTART:20270105T090000")).toBe("2027-01-05T09:00:00");
    expect(start("DTSTART;TZID=Bureau:20270105T090000")).toBe(
      "2027-01-05T09:00:00",
    );
  });

  it("without an end has none, and with a duration has its end", () => {
    const [none, lasting] = read(
      event("UID:a", "DTSTART:20270105T090000Z"),
      event("UID:b", "DTSTART:20270105T090000Z", "DURATION:PT45M"),
    );
    expect(none?.end).toBeUndefined();
    expect(lasting?.end).toBe("2027-01-05T09:45:00Z");
  });

  it("without a start keeps its row, whose dates are said unreadable", () => {
    const [row] = [
      ...readCalendar(calendar(event("UID:a", "SUMMARY:Sans date")), UNTIL)
        .rows,
    ];
    expect(row).toMatchObject({
      unreadable: [1, 2],
      why: "event_without_date",
    });
    expect(row && named(row)).toEqual({ title: "Sans date", identifier: "a" });
  });

  it("on a day or at a time that does not exist is said unreadable", () => {
    for (const lines of [
      ["DTSTART;VALUE=DATE:20270230"],
      ["DTSTART:20270105T250000Z"],
      ["DTSTART:tomorrow"],
      ["DTSTART;VALUE=DATE:20270227", "DTEND;VALUE=DATE:20270230"],
    ]) {
      const [row] = [
        ...readCalendar(calendar(event("UID:a", ...lines)), UNTIL).rows,
      ];
      expect(row, lines.join()).toMatchObject({
        unreadable: [1, 2],
        why: "event_date_wrong",
      });
    }
  });

  it("without an identifier is a row of its own", () => {
    const rows = read(
      event("SUMMARY:Un", "DTSTART:20270105T090000Z"),
      event("SUMMARY:Deux", "DTSTART:20270105T090000Z"),
    );
    expect(rows.map(({ title }) => title)).toEqual(["Un", "Deux"]);
    expect(rows.map(({ identifier }) => identifier)).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe("an event that repeats", () => {
  const weekly = (...lines: string[]) =>
    event(
      "UID:s",
      "SUMMARY:Point",
      "DTSTART;TZID=Heure de Paris:20270322T090000",
      "DTEND;TZID=Heure de Paris:20270322T093000",
      ...lines,
    );

  it("is a row per date, at the same time on each side of summer time", () => {
    expect(
      read(PARIS, weekly("RRULE:FREQ=WEEKLY;COUNT=2")).map(
        ({ start, end, identifier }) => [start, end, identifier],
      ),
    ).toEqual([
      ["2027-03-22T08:00:00Z", "2027-03-22T08:30:00Z", "s/20270322T090000"],
      ["2027-03-29T07:00:00Z", "2027-03-29T07:30:00Z", "s/20270329T090000"],
    ]);
  });

  it("follows the dates taken out, moved, renamed and added", () => {
    const rows = read(
      PARIS,
      weekly(
        "RRULE:FREQ=WEEKLY;COUNT=4",
        "EXDATE;TZID=Heure de Paris:20270329T090000",
        "RDATE;TZID=Heure de Paris:20270324T090000",
      ),
      event(
        "UID:s",
        "RECURRENCE-ID;TZID=Heure de Paris:20270405T090000",
        "SUMMARY:Point déplacé",
        "DTSTART;TZID=Heure de Paris:20270406T140000",
        "DTEND;TZID=Heure de Paris:20270406T143000",
      ),
    );
    expect(rows.map((row) => [row.title, row.start, row.identifier])).toEqual([
      ["Point", "2027-03-22T08:00:00Z", "s/20270322T090000"],
      ["Point", "2027-03-24T08:00:00Z", "s/20270324T090000"],
      // Its identifier is the date it had: the same row, once moved.
      ["Point déplacé", "2027-04-06T12:00:00Z", "s/20270405T090000"],
      ["Point", "2027-04-12T07:00:00Z", "s/20270412T090000"],
    ]);
  });

  it("on dates it names, without a rule, keeps its own first", () => {
    const starts = (...lines: string[]) =>
      read(PARIS, event("UID:n", ...lines)).map((row) => row.start);
    expect(
      starts(
        "DTSTART;TZID=Heure de Paris:20270322T090000",
        "RDATE;TZID=Heure de Paris:20270405T090000,20270329T090000",
      ),
    ).toEqual([
      "2027-03-22T08:00:00Z",
      "2027-03-29T07:00:00Z",
      "2027-04-05T07:00:00Z",
    ]);
    expect(
      starts("DTSTART;VALUE=DATE:20270301", "RDATE;VALUE=DATE:20270305"),
    ).toEqual(["2027-03-01", "2027-03-05"]);
    // A date before its own comes first, and its own is still one.
    expect(
      starts("DTSTART;VALUE=DATE:20270301", "RDATE;VALUE=DATE:20270220"),
    ).toEqual(["2027-02-20", "2027-03-01"]);
  });

  it("is one row for a date named twice, or given by its rule too", () => {
    const starts = (...lines: string[]) =>
      read(event("UID:n", "DTSTART;VALUE=DATE:20270301", ...lines)).map(
        (row) => row.start,
      );
    expect(
      starts("RDATE;VALUE=DATE:20270301,20270305", "RDATE;VALUE=DATE:20270305"),
    ).toEqual(["2027-03-01", "2027-03-05"]);
    expect(
      starts("RRULE:FREQ=DAILY;COUNT=3", "RDATE;VALUE=DATE:20270302"),
    ).toEqual(["2027-03-01", "2027-03-02", "2027-03-03"]);
    // Its own date taken out stays out.
    expect(
      starts("RDATE;VALUE=DATE:20270305", "EXDATE;VALUE=DATE:20270301"),
    ).toEqual(["2027-03-05"]);
  });

  it("without an end stops at the day it is read until", () => {
    const rows = read(
      event("UID:j", "DTSTART;VALUE=DATE:20270601", "RRULE:FREQ=DAILY"),
    );
    expect(rows).toHaveLength(30);
    expect(rows.at(-1)?.start).toBe("2027-06-30");
    expect(datesUntil(new Date("2026-06-29T10:00:00Z"))).toBe("2027-06-30");
  });

  it("every second is refused, not read", () => {
    expect(() =>
      read(event("UID:x", "DTSTART:20270101T000000Z", "RRULE:FREQ=SECONDLY")),
    ).toThrow(expect.objectContaining({ code: "import_too_large" }));
    // Its ceiling is 50,000 dates, each worked out: 6 s on a slow machine.
  }, 30_000);

  it("by week numbers, which cannot be followed, is said unreadable once", () => {
    const rows = [
      ...readCalendar(
        calendar(
          event(
            "UID:x",
            "DTSTART:20270101T000000Z",
            "RRULE:FREQ=YEARLY;BYWEEKNO=53;BYDAY=MO",
          ),
          event("UID:y", "DTSTART:20270101T000000Z"),
        ),
        UNTIL,
      ).rows,
    ];
    expect(
      rows.map((row) => [named(row).identifier, row.unreadable, row.why]),
    ).toEqual([
      ["x", [1, 2], "event_rule_unread"],
      ["y", undefined, undefined],
    ]);
  });

  it("changed on a date, in a file without its series, is that date", () => {
    expect(
      read(
        event(
          "UID:s",
          "RECURRENCE-ID:20270405T070000Z",
          "SUMMARY:Seul",
          "DTSTART:20270405T080000Z",
        ),
      ),
    ).toMatchObject([{ title: "Seul", identifier: "s/20270405T070000Z" }]);
  });
});

describe("a calendar file", () => {
  it("may hold several calendars, and tasks, which are counted", () => {
    const one = (uid: string) =>
      calendar(
        "BEGIN:VTODO\nUID:t\nSUMMARY:Tâche\nEND:VTODO",
        event(`UID:${uid}`, "DTSTART:20270105T090000Z"),
      );
    const { tasks, rows } = readCalendar(one("a") + one("b"), UNTIL);
    expect([...rows].map((row) => named(row).identifier)).toEqual(["a", "b"]);
    expect(tasks).toBe(2);
  });

  it("is refused when it is something else, or cut short", () => {
    for (const source of [
      "",
      "Nom;Date\nAda;2027-01-05",
      "<html></html>",
      "BEGIN:VCARD\r\nVERSION:4.0\r\nFN:Ada\r\nEND:VCARD\r\n",
      "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\n",
      calendar(event("UID:a", "RRULE:FREQ=NONSENSE")),
    ]) {
      expect(() => readCalendar(source, UNTIL), source).toThrow(
        expect.objectContaining({ code: "invalid_import" }),
      );
    }
  });
});
