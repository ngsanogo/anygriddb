# 0226 — A calendar file is read as rows

- Status: Accepted
- Date: 2026-12-23
- Amends: 0064, 0188, 0192

## Context

Shifts, bookings, school terms, public holidays and a room's use are kept in
calendars, and every calendar service gives them as an iCalendar file
(RFC 5545), sent or published at an address. To put them in a table, one had
to turn that file into a CSV with another tool.

The format is not a list of rows. An event that repeats is written once, with
a rule; the dates taken out, moved or changed are written apart. Its times
name zones the file defines itself, and the end of an event of whole days is
the day after its last.

## Decision

- **`.ics` is an import format like the others** (`text/calendar`), sent or
  read from a link, by the same routes, under the same rights, in the same
  confined process (ADR 0203). A `webcal:` address is read as the HTTPS one it
  stands for.
- **One row per date.** An event that repeats gives a row for each of its
  dates, up to 366 days after the day the file is read; what the file says of
  one date (taken out, moved, renamed) is followed. A series of more than
  50,000 dates is refused.
- **An event whose dates cannot be told is left out by name:** no start, a day
  no month has, or a rule by week numbers, which the library gets wrong. The
  import's report gives its line, its title and which of the three it is.
- **The columns are always the same twelve**, whatever the events hold:
  title, start, end, all day, location, description, status, organizer,
  attendees, categories, link, identifier. They are named in the language of
  who imports. An import made again finds the same columns.
- **The identifier is the event's own (`UID`), followed for a series by the
  date it was planned at.** An occurrence that moves keeps it, so an import by
  that key updates its row.
- **A cell holds what a person reads on the calendar:** the last day of an
  event of whole days, not the day after; an instant in UTC when the file says
  its zone, defined there or known by its usual name; else the time as
  written, read in the zone of who imports.
- **`ical.js` reads the format** (MPL-2.0, no dependency of its own),
  unmodified.

## Rejected

- **One row per event, the rule in a cell.** A table is filtered and counted
  by dates: a weekly meeting on one line, dated years ago, is on no week.
- **A reader of our own.** Rules of repetition and zones are where such
  readers are wrong; this one is maintained and tested on real calendars.
- **Tasks, journals and free or busy times** (`VTODO`, `VJOURNAL`,
  `VFREEBUSY`). They have other columns, and few services publish them. The
  page that imports says how many tasks a file holds.

## Consequences

- A file is parsed whole, so it is held to the size of a JSON one, 20 MiB.
- The dates past a year are not there: importing again, by the identifier,
  brings them.
