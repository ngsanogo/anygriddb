/**
 * Reads an iCalendar file (RFC 5545) as an import's rows (ADR 0226): one
 * per event, and one per date of an event that repeats. A calendar says
 * when things take place in its own way (zones it defines, a last day it
 * does not count, a rule for the dates to come): a cell holds the day, or
 * the instant, a person reads on it.
 */
import {
  AppError,
  ceilingOf,
  type ErrorCode,
  EVENT_COLUMNS,
  type EventColumn,
  isIsoDate,
  type InferredField,
  isTimeZone,
  readInstantText,
} from "@tableurdb/core";
import ICAL from "ical.js";

/**
 * What a column is, where the format says so: a title that comes back each
 * week is no choice in a list. The rest is guessed from its values.
 */
export const EVENT_TYPES: Partial<Record<EventColumn, InferredField>> = {
  title: { fieldType: "text" },
  allDay: { fieldType: "boolean" },
  location: { fieldType: "text" },
  description: { fieldType: "long_text" },
  organizer: { fieldType: "text" },
  attendees: { fieldType: "long_text" },
  categories: { fieldType: "text" },
  identifier: { fieldType: "text" },
};

const START = EVENT_COLUMNS.indexOf("start");
const END = EVENT_COLUMNS.indexOf("end");

/** Why an event has no moment to keep, as a refusal's code. */
export const EVENT_REFUSALS = [
  "event_without_date",
  "event_date_wrong",
  "event_rule_unread",
] as const satisfies readonly ErrorCode[];
type EventRefusal = (typeof EVENT_REFUSALS)[number];

export type EventRow = {
  cells: string[];
  /** Columns whose date the file does not state: refused on its line. */
  unreadable?: number[];
  /** Why, said once for the event. */
  why?: EventRefusal;
};

/** Dates of one series: a rule of every second is no calendar. */
const SERIES_DATES = ceilingOf("import.calendar_dates");

/** How far ahead the dates of an event that repeats are read, in days. */
const DAYS_AHEAD = ceilingOf("import.calendar_days");

/** Until when the dates of an event that repeats are read. */
export function datesUntil(now: Date): string {
  return new Date(now.getTime() + DAYS_AHEAD * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

type Time = InstanceType<typeof ICAL.Time>;
type Component = InstanceType<typeof ICAL.Component>;
type Property = InstanceType<typeof ICAL.Property>;

const two = (value: number) => String(value).padStart(2, "0");

function dayText(time: Time): string {
  return `${String(time.year).padStart(4, "0")}-${two(time.month)}-${two(time.day)}`;
}

/**
 * A moment as a cell holds it: a day alone, an instant in UTC, or, for a
 * time that names no zone or one nobody defines, the time as written, read
 * in the zone of who imports.
 */
function momentText(time: Time, tzid: string | undefined): string {
  if (time.isDate) return dayText(time);
  const wall = `${dayText(time)}T${two(time.hour)}:${two(time.minute)}:${two(time.second)}`;
  const known =
    time.zone !== ICAL.Timezone.localTimezone && time.zone.tzid !== "floating";
  if (known) {
    return new Date(time.toUnixTime() * 1_000)
      .toISOString()
      .replace(".000Z", "Z");
  }
  if (!tzid) return wall;
  // Named, and defined nowhere in the file: a zone's usual name is enough.
  const zone = tzid.replace(/^\/[^/]+\/(?=[A-Z])/, "");
  return isTimeZone(zone)
    ? (readInstantText(wall, { timeZone: zone }) ?? wall)
    : wall;
}

function tzidOf(event: Component, name: string): string | undefined {
  const value = event.getFirstProperty(name)?.getParameter("tzid");
  return typeof value === "string" ? value : undefined;
}

function text(event: Component, name: string): string {
  const value = event.getFirstPropertyValue(name);
  return value === null ? "" : String(value).trim();
}

/** `mailto:ada@example.org`, with its name when the calendar gives one. */
function person(property: Property): string {
  const address = String(property.getFirstValue() ?? "").replace(
    /^mailto:/i,
    "",
  );
  const name = property.getParameter("cn");
  return typeof name === "string" && name !== "" && name !== address
    ? `${name} <${address}>`
    : address;
}

function list(event: Component, name: string): string {
  return event
    .getAllProperties(name)
    .flatMap((property): unknown[] => property.getValues())
    .map((value) => String(value).trim())
    .filter(Boolean)
    .join(", ");
}

/** `CONFIRMED` as a person writes it. */
function status(event: Component): string {
  const value = text(event, "status").toLowerCase();
  return value === ""
    ? ""
    : `${value.charAt(0).toUpperCase()}${value.slice(1)}`;
}

/** The end a person reads: an event of whole days ends on its last one. */
function endText(event: Component, start: Time, end: Time): string {
  const said = event.hasProperty("dtend") || event.hasProperty("duration");
  if (!start.isDate) {
    return said
      ? momentText(end, tzidOf(event, "dtend") ?? tzidOf(event, "dtstart"))
      : "";
  }
  if (!end.isDate || end.compareDateOnlyTz(start, end.zone) <= 0) {
    return dayText(start);
  }
  const last = end.clone();
  last.adjust(-1, 0, 0, 0);
  return dayText(last);
}

/** The row of one event, or of one date of an event that repeats. */
function rowOf(
  event: Component,
  identifier: string,
  read: { start: Time; end: Time } | EventRefusal,
): EventRow {
  const moment = typeof read === "string" ? undefined : read;
  const about: Record<EventColumn, string> = {
    title: text(event, "summary"),
    start: moment ? momentText(moment.start, tzidOf(event, "dtstart")) : "",
    end: moment ? endText(event, moment.start, moment.end) : "",
    allDay: moment ? String(moment.start.isDate) : "",
    location: text(event, "location"),
    description: text(event, "description"),
    status: status(event),
    organizer: event.getAllProperties("organizer").map(person).join(", "),
    attendees: event.getAllProperties("attendee").map(person).join(", "),
    categories: list(event, "categories"),
    link: text(event, "url"),
    identifier,
  };
  return {
    cells: EVENT_COLUMNS.map((column) => about[column]),
    ...(typeof read === "string"
      ? { unreadable: [START, END], why: read }
      : {}),
  };
}

/** One date of a series: the series' identifier, and the date it had. */
function dateIdentifier(uid: string, date: Time): string {
  return `${uid}/${date.toICALString()}`;
}

type Occurrence = { date: Time; row: EventRow };

/**
 * The dates of an event that repeats, those moved or changed as they are.
 * Undefined once its rule cannot be followed: one the format does not have,
 * or one by week numbers, whose dates the library gets wrong.
 */
function datesOf(
  event: InstanceType<typeof ICAL.Event>,
): (() => Occurrence | "end" | undefined) | undefined {
  const byWeek = event.component
    .getAllProperties("rrule")
    .some((rule) => /BYWEEKNO/i.test(String(rule.getFirstValue())));
  if (byWeek) return undefined;
  try {
    // A rule gives the event's own date first; dates that are only named
    // (`RDATE`) leave it out, which the format counts all the same.
    if (!event.component.hasProperty("rrule")) {
      const own = new ICAL.Property("rdate");
      own.setValue(event.startDate);
      event.component.addProperty(own);
    }
    const dates = event.iterator();
    return () => {
      try {
        // Nothing once the rule has no date left, whatever its type says.
        const date = dates.next() as Time | undefined;
        if (!date) return "end";
        const { item, startDate, endDate } = event.getOccurrenceDetails(date);
        const moment = { start: startDate, end: endDate };
        const identifier = dateIdentifier(event.uid, date);
        return { date, row: rowOf(item.component, identifier, moment) };
      } catch {
        return undefined;
      }
    };
  } catch {
    return undefined;
  }
}

function* seriesRows(
  event: InstanceType<typeof ICAL.Event>,
  uid: string,
  until: string,
): Generator<EventRow> {
  const next = datesOf(event);
  let before = "";
  for (let passed = 1; ; passed += 1) {
    const found = next?.();
    if (found === undefined) {
      yield rowOf(event.component, uid, "event_rule_unread");
      return;
    }
    if (found === "end" || dayText(found.date) > until) return;
    if (passed > SERIES_DATES) throw new AppError("import_too_large");
    // A date named twice, or named and given by the rule, is one date.
    const date = found.date.toICALString();
    if (date !== before) yield found.row;
    before = date;
  }
}

const CLOCK = /^T(?:[01]\d|2[0-3]):[0-5]\d:(?:[0-5]\d|60)Z?$/;

/**
 * Whether a date is one, as the file writes it. The library reads the 30
 * of February as the 2 of March, and says nothing.
 */
function isWrittenRight(event: Component, name: string): boolean {
  const property = event.getFirstProperty(name);
  if (!property) return true;
  const written = String((property.toJSON() as unknown[])[3]);
  return (
    isIsoDate(written.slice(0, 10)) &&
    (written.length === 10 || CLOCK.test(written.slice(10)))
  );
}

/** The moment of an event alone, or why the file states none. */
function momentOf(
  event: InstanceType<typeof ICAL.Event>,
): { start: Time; end: Time } | EventRefusal {
  const { component } = event;
  if (!component.hasProperty("dtstart")) return "event_without_date";
  if (
    !isWrittenRight(component, "dtstart") ||
    !isWrittenRight(component, "dtend")
  ) {
    return "event_date_wrong";
  }
  try {
    const start = event.startDate as Time | null;
    if (!start || !Number.isFinite(start.toUnixTime())) {
      return "event_date_wrong";
    }
    return { start, end: event.endDate };
  } catch {
    return "event_date_wrong";
  }
}

/** A calendar's events: those of one identifier together, in file order. */
function eventsByUid(
  calendars: readonly Component[],
): Map<string, Component[]> {
  const events = new Map<string, Component[]>();
  let unnamed = 0;
  for (const calendar of calendars) {
    for (const event of calendar.getAllSubcomponents("vevent")) {
      const uid = text(event, "uid");
      // Without an identifier, an event is one of its own.
      const key = uid === "" ? `\0${(unnamed += 1)}` : uid;
      const same = events.get(key);
      if (same) same.push(event);
      else events.set(key, [event]);
    }
  }
  return events;
}

/** The calendars of a file, or its refusal. */
function calendarsOf(source: string): Component[] {
  let calendars: Component[];
  try {
    const parsed = ICAL.parse(source) as unknown[];
    const all = Array.isArray(parsed[0]) ? parsed : [parsed];
    calendars = all.map((item) => new ICAL.Component(item as never));
  } catch (error) {
    throw new AppError("invalid_import", { cause: error });
  }
  if (calendars.some((calendar) => calendar.name !== "vcalendar")) {
    throw new AppError("invalid_import");
  }
  return calendars;
}

/**
 * What a calendar file holds: its events as rows, and how many tasks,
 * which are no event and are left out. The dates of an event that repeats
 * are read up to `until` (`datesUntil`): most repeat without an end. The
 * file's own moves, changes and cancellations of a date are followed.
 */
export function readCalendar(
  source: string,
  until: string,
): { tasks: number; rows: Generator<EventRow> } {
  const calendars = calendarsOf(source);
  return {
    tasks: calendars.reduce(
      (sum, calendar) => sum + calendar.getAllSubcomponents("vtodo").length,
      0,
    ),
    rows: eventRows(calendars, until),
  };
}

function* eventRows(
  calendars: readonly Component[],
  until: string,
): Generator<EventRow> {
  for (const [key, events] of eventsByUid(calendars)) {
    const uid = key.startsWith("\0") ? "" : key;
    const changed = events.filter((event) =>
      event.hasProperty("recurrence-id"),
    );
    const whole = events.filter((event) => !event.hasProperty("recurrence-id"));
    for (const component of whole) {
      const event = new ICAL.Event(component, { exceptions: changed });
      const moment = momentOf(event);
      if (event.isRecurring() && typeof moment !== "string") {
        yield* seriesRows(event, uid, until);
      } else yield rowOf(component, uid, moment);
    }
    if (whole.length > 0) continue;
    // A date changed in a series the file does not hold.
    for (const component of changed) {
      const event = new ICAL.Event(component, { exceptions: [] });
      yield rowOf(
        component,
        dateIdentifier(uid, event.recurrenceId),
        momentOf(event),
      );
    }
  }
}
