# 0208 — A list of records goes on from its last record

- Status: Accepted; amended by 0218
- Date: 2026-12-14
- Relates to: 0099 (scripts read records through the same list), 0200 (what
  stays compatible from 1.0), 0205 (the API's document)

## Context

The API gave a table's records by a count: `offset` says how many to skip. A
program that reads a whole table asks page after page while people go on
working. Each record deleted before the place it has reached moves the rest up
by one, and the first record of the next page is passed over. Nothing tells the
program: its file is short by as many records as were deleted.

An export reads its pages from the last row read, in one snapshot. A program
had no way to do the same.

## Decision

- **Each page says where the next one starts**, in `next`: a text to send back
  as `after`, with the rest of the query as it was. It is null once there is
  nothing after. A program has one loop to write, whatever it asks.
- **In the table's own order**, with or without a filter or a search, the list
  goes on after the last record given. A record deleted, or added, moves no
  other past the reader.
- **In a sort's order** it goes on at a count, as `offset` does, and so does the
  copy of a client's table and a client's view without a key, whose rows
  nothing names. The document says it.
- **The text is not to be read.** What it holds may change with a version; a
  place is good for the reading that gave it. One that is not the API's, or
  that another order gave, is refused (`invalid_query`), never read as a start.
- `total` stays what the request matches: the records given so far and those
  that remain (in the table's order, as the first page counted: 0218). `offset` stays, to open a page by its number.

REST, the assistant's tool `list_records` and a script's `records.list` share
the list, and take `after` alike.

## Rejected

- **A snapshot held from one page to the next.** It would keep a transaction
  open on the instance, or on a client's database, for as long as a program
  likes.
- **`next` left out of a sorted list.** A program that reads until `next` is
  null would stop at its first page, and take it for the whole.
- **A place in a sort's order.** Each engine orders empty values and accents
  its own way, and the values sorted on change under the reader: a record moved
  would still be missed. A program that needs every record reads without a sort.

## Consequences

- A record someone drags to another place between two pages, or whose key
  changes in a client's table, may still be missed or given twice.
- Nothing changes for a program that sends `offset`.
