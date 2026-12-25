# 0238 — A table's proposals that wait

- Status: Accepted
- Date: 2026-12-25
- Amends: [0237](0237-a-change-proposed-to-a-row.md), whose "not now" left a
  table with no list of its proposals that wait
- Relates to: 0144 and 0145 (fields shown on some rows), 0233 (a rule of
  rows)

## Context

A change proposed to a row is answered from that row's panel (ADR 0237), and
whoever may write the row is told of it in the bell. Past the notice, nothing
said which rows of a table still held a proposal: someone who answers them
found each again by its notice, or opened the rows one after the other. And
the count on a row's tab was of every proposal waiting on it, those naming
only fields hidden from its reader included: it could say one where the list
under it was empty.

## Decision

- **A row that holds a proposal waiting says so in the grid**, beside its
  number: a mark with their count, which opens the row on its proposals. A
  row shows one mark: a change made outside the product to a sealed row, then
  a state that holds the row, then proposals waiting, then comments.
- **A table lists its proposals that wait** (Data › Proposed changes; the
  command palette too): the one waiting longest first, each with the name of
  its row, who proposed it, when, and the fields it names. It names no value.
  Opening one opens its row on its proposals, where it is answered: nothing
  is answered from the list. It is offered to whoever may propose or answer
  one, where one can be made.
- **Both are what their reader may read.** A proposal counts, and is listed,
  for someone only when it names at least one field they are shown in the
  table; the list names only those fields, and leaves out a row deleted since
  or outside a rule of rows that binds its reader. A row whose primary field
  its reader is not shown is named by its identifier.
- **The list is bounded:** as many as a row's panel lists. Past that it says
  that others wait, and shows them once these are answered. It is read a part
  at a time, each part's rows asked of the read engine in one statement, for a
  bounded number of parts: under a rule of rows that leaves a reader few rows
  of a table holding many proposals, it can say that others wait and list
  fewer than it could.
- **One index** serves both: the proposals not answered, by table.

## Rejected

- **Answering from the list.** Accepting says what its accepter saw of the row
  (ADR 0103): the row is open when it is answered.
- **A count on the table's tab or in the navigation.** One more number read
  on every page for every reader, where the bell already tells whoever must
  answer.
- **Counting, for a field shown on some rows only, row by row.** The count is
  asked for every row of a page at once; a proposal that names only such a
  field, on a row where its reader is not shown it, is counted for them and
  absent from the row's list.

## Consequences

- One migration: a partial index on `row_proposals`.
- A reader bound by a rule of fields may see a smaller count than someone
  else on the same row.
