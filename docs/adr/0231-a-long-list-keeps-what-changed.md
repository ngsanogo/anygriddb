# 0231 — A long list of links keeps what changed in it

- Status: Accepted
- Date: 2026-12-24

## Context

A link shown on both sides is written in the history of both rows. The row
that many others link to got, at each change, its whole list before and its
whole list after. One write of many rows makes one event of it, but rows are
mostly added one at a time: under a row that lists 5,000, each one added wrote
223 KB of history, and 889 KB under one that lists 20,000. By that
measure, filling it one row at a time takes some 9 GB of the trail, which nothing
removes before its retention.

Nobody reads such a list twice over either: the row's history cut both sides
after 280 characters, and the row that had changed was seldom among them.

## Decision

- **Past 100 rows on either side, an event keeps the length of the list and
  what changed in it**: `{"count": 5000, "removed": []}` before,
  `{"count": 5001, "added": ["…"]}` after. At 100 or fewer, both lists are kept
  whole, as they were.
- **The event says it by itself.** Its form tells a list from a change, with no
  other event to read and no version to know.
- **What is already written stays as it is.** The trail is only added to.
- **The history shows it as it is kept**: the length, then the rows that joined
  or left, by their titles.

## Rejected

- **Changes alone, whatever the length.** A short list read whole is the
  clearest, and an event that says "added" where the ones before it hold a list
  would make every reader learn both forms for a few bytes.
- **No event on the side that did not make the link.** Its history would no
  longer say who linked a row to it, nor when.

## Consequences

- What a long list held at a given moment is found from its last whole list and
  the changes since, or from the histories of the rows that link to it, which
  hold their own side whole.
- A collector that receives the trail's copy (ADR 0120) meets both forms.
- Nothing puts such a list back from the trail: a list of many rows never was
  (ADR 0089), and a deleted row's own links are kept apart, whole.
