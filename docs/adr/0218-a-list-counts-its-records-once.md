# 0218 — A list counts its records once

- Status: Accepted
- Date: 2026-12-21
- Amends: [0208](0208-a-list-goes-on-from-its-last-record.md)

## Context

A page of records says `total`, the records the request matches. A page read
after another counted the records that remain after the last one given, and
added those given before. A program that reads a table whole asks for page
after page, and each page counted again what was left: the read was square in
the table's size. Read in pages of 1,000, a table of 900,000 generated records
took 14.6 s, 4.0 s without the counts; filtered, 270,000 records in pages of
100 took 25.5 s, of which 22 went to counting. A count that ran out of time
was tried again on each page, and waited its whole limit each time.

## Decision

- **In the table's own order, the first page counts, and its total goes on in
  `next`.** A page read from that `next` says the same total without
  counting.
- **A page that may reach that total counts again**: the records added since
  are read, and the total says them. A page shorter than its limit gave the
  last record: what was given is the total.
- **An estimate goes on as an estimate**, leaving room for one more record
  after a full page, as before. A count that ran out of time is not tried
  again on each page.
- **The total goes on only for the request it was counted for**: the table,
  the view, the filter, the search, the time zone and `exactTotal`. A page
  asked otherwise counts for itself. The text shows the total to whoever
  holds it, so it names no reader: binding the count to one would hide
  nothing. A text another account was given announces that count until a
  page counts again, as a read does when records are added under it; the
  records it gives are always that account's own.
- A sort's order, read by a count, counts on each page as before: each of its
  pages already reads every record before it.

## Consequences

- Between the first page and the end, `total` is what the first page counted:
  records deleted or added meanwhile change it on the page that reaches it, or
  on the last.
- A program that reads until `next` is null, or until it was given `total`
  records, stops at the last record as before.
- A `next` given by a version before this one is still read; its first page
  after counts.
