# 0232 — A program is told what changed in a table since a place

- Status: Accepted
- Date: 2026-12-24
- Relates to: 0069 (how long the change trail is kept), 0131 (reading rows and
  taking them out), 0144 (a field shown on some rows), 0208 (a list goes on
  from its last record), 0211 (a reader limited to shared views)

## Context

A program that keeps a copy of a table (a warehouse, a search index, another
application) had two ways to stay in step. It could read the whole table again,
which costs the table's size each time and still does not say which records are
gone. Or it could take a webhook, which tells each change once: whatever passes
while the program is down is lost, and nothing says that anything was.

The change trail already holds every write to a row, for as long as the
instance keeps it.

## Decision

`GET /api/v1/tables/{tableId}/changes`, and the tool `list_changes`.

- **A place, then what changed after it.** Asked without `since`, it tells
  nothing and gives `next`, the place of now. The program reads the table whole
  (0208), then asks with `since`: the answer holds `records`, those added or
  changed, `gone`, the ids of those no longer there, `next`, the place to ask
  from the next time, and `more`, true while changes remain to be told now.
  Taken before the whole read, the place loses nothing written during it.
- **What a record holds now, not what each write did.** The trail says which
  records changed; they are then read as any read gives them, with the caller's
  field rules. A record changed ten times is told once, as it is. Applying an
  answer twice changes nothing, so a change may be told again.
- **In the order transactions were numbered, below the oldest still writing.**
  Events are read by their transaction's number, then their id, and only under
  the number of the oldest transaction that has not ended. Above it, a
  transaction may still write an event under a lower number than one already
  seen; below it none can. A place therefore never passes a change it did not
  tell. The cost: a change is told once every write begun before it has ended,
  so a transaction left open holds the changes back, on every table.
- **Refused to whoever reads some rows only** (`changes_under_rules`): a rule of
  rows, a field shown on some rows only (0144), or a limit to shared views
  (0211). Such a reader's rows come and go without a change of their own (a
  date that passes, a value in another field, a view's filter), which no event
  tells; and a change to a row they do not read would be told by its id, where
  the live channel tells them only that something moved.
- **Nothing of a hidden field.** An update that changed hidden fields alone is
  not told, neither its record nor its moment.
- **A place may be lost** (`410 changes_lost`): the program takes a new one and
  reads the table whole. It is lost when what the caller reads of each record
  changed (a field added, removed, renamed, set otherwise, hidden or shown),
  since every record is then another with no event for any; when the database
  is not the one that gave it (a backup restored holds neither the later
  changes nor the same numbers); and after 364 days, the trail keeping a year
  at least (0069).
- **The text is not to be read**, as a list's `next` (0208): signed by the
  instance, refused when anyone else wrote it.
- It asks what reading records asks: `rows.read`, and `data.export` through a
  token (0131).

## Rejected

- **A subscription over a socket for third parties.** It tells changes as they
  happen and loses those that pass while the program is away, as a webhook
  does; the program must still be able to ask what it missed, which is this.
- **Each write as an event, with its old and new values.** The trail keeps
  whole rows as they were written: a field hidden since, or shown on some rows,
  would have to be taken out of every past value. The record as it is now goes
  through the one read that already applies the rules.
- **A date to ask from** (`modified since`). Two writes share an instant, a
  transaction's instant is its start and not its end, and a deleted record has
  no date left to be found by.
- **The order events were written in.** A transaction that began earlier may
  write later: a reader past its place would never see it. Waiting on that
  order needs a horizon noted by the reader between two calls, which a
  program's place cannot hold without a wait of one call more.
- **Serving a reader under a rule of rows, records they do not read being told
  as gone.** It names rows by their id to someone who may not know they exist.

## Consequences

- A client's table is not told (`external_action_unavailable`): its rows change
  in the client's database, where no trail of the instance follows them.
- A value a record takes from other records (a linked record's title, a lookup,
  a rollup) changes without its own record being told. A program that keeps
  such values reads them again on its own schedule.
- A record's place among the others is not part of what is told.
- One more index on the change trail, `(table_id, xact_id, id)` over the events
  that name a row (migration 0005). On two million generated events, 50,000 of
  them of the table read: 0.4 ms when nothing changed, 4 ms for a thousand
  changes, 9 ms when hidden fields make each update's changed fields be read.
- An option's colour or a field's label changed loses every place on that
  table: what a record holds is compared whole, never guessed.
