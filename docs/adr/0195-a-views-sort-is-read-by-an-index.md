# 0195 — A view's sort is read by an index

- Status: Accepted; amended by 0224
- Date: 2026-12-06

## Context

Every AnyGridDB table has one index for its order: the place people gave
the rows, then when they came (ADR 0060). A view sorted by a field had
none: each page it read sorted the whole table first, the first page as
the last, and threw the rest of the sort away. A grid reads a page each
time it scrolls past one.

On 300,000 generated rows, PostgreSQL held to one core, the page at the
90,000th row of a view sorted by a text took 5.6 s, and 0.3 s by a
number; read in the table's own order, 20 ms. Ten people and two
integrations sorting a table of 100,000 rows kept one core of PostgreSQL
busy every hour of an 8-hour run, and some sorts passed a read's time
(`read_timeout`).

## Decision

- **A table has an index for each field and direction one of its live
  views orders its rows by first** (its first group, else its first
  sort): the field's value as reads order by it, empty cells last, then
  the place and the number. A page of the view is found by walking it;
  only that page's rows may be put in order again.
- **Only where the read orders by the stored value:** a text by its
  lowercase, an empty one as no value; a number, a rating, a duration, a
  date, an instant as they are; a checkbox as 1 or 0. A choice orders by
  its options' order, a link by its first label, a person by an id, a
  computed field by what it computes: those sort as before. So does a
  reader whose rules show the field on some rows only, and a client's
  table, which AnyGridDB does not index.
- **Eight at most on a table,** those the most views order by: each is
  one more to write at every change of a row.
- **The task `sort_indexes` keeps them in step,** a few seconds after a
  view is made, saved, copied, put in the trash or taken back, and after
  a field is converted (its column is a new one), then every hour for
  every table: what a restore or a template changed without a word. One
  run at a time, in the instance's own lane.
- **It asks the tables' owner** (ADR 0119): `ag_create_sort_index`
  reads the column's type and writes the index itself, from names only;
  `ag_drop_sort_index` drops a sort index of the table named and nothing
  else. A build in a transaction holds the table's writes: the task
  builds only on a table of at most 64 MiB of rows (half a second on one
  core), and waits two seconds at most for the writes under way.
- **A larger table's index is built beside the writes by the tables'
  owner:** at the start when the application owns them, or by
  `anygriddb database indexes` (under Compose, `docker compose run --rm
indexes`). The start says how many wait for it, and an alert of
  Administration's Health, mailed to administrators, stays open while any
  does.

## Rejected

- **An index chosen by the person, a field's "indexed" setting.** It
  asks people to know what a sort costs, and leaves the views of those
  who do not as slow as before.
- **Indexes for the sorts requests ask without a view.** The same field
  may be asked once by a script and never again: the index follows what
  is kept, the views. A request sorted as a view is uses its index.
- **Every field indexed.** Each change of a row would write them all.
- **Read the page after the last one read (keyset).** A grid jumps to
  any row with its scroll bar, and a page is read by its position.
- **More memory for each sort.** A larger `work_mem` keeps a sort off
  the disk, and still sorts the whole table at every page, on the core
  that saturated.

## Consequences

- A view sorted by a field reads its pages in about the time the table's
  own order takes: on the rows above, 61 ms for the text and 30 ms for the
  number at the 90,000th row, and 0.1 ms for the first page.
- Each such index is written at every change of a row of its table, and
  holds some of the table's size on disk.
- A sort set on a view of a large table, under a role of its own, waits
  for the owner's command; it reads as before meanwhile.
