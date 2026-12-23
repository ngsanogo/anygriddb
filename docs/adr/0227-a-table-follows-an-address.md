# 0227 — A table follows a file at an address

- Status: Accepted
- Date: 2026-12-23
- Amends: 0188, 0192

## Context

A file read from a link was read once (ADR 0188). A supplier's price list, a
published sheet or a team's calendar changes every day, and someone had to
import it again by hand, with the same choices.

Since an import by key leaves alone the rows that have not changed, reading a
file again writes only what differs: doing it often costs the trail nothing.

## Decision

- **Following an address is an action of an automation**, `import_file`, and no
  object of its own. A schedule, an author whose rights are asked at each run,
  a history, a trial, a pause, a notice when it fails, what happens when its
  author leaves or a field goes: automations have all of it already.
- **It runs on a schedule or a call to the automation's address**, never on a
  row's own trigger, which would read the whole file at each write. It is an
  action of the automation itself, not of a branch or a loop.
- **A key is required.** A line without one is refused: added, it would be
  added again at each run.
- **Columns are named, not counted.** Each field keeps the name its column has
  in the file, so columns may move or be added. When a named one is gone the
  run fails and says which, rather than leave a field out of date in silence.
  The language of the names the import gives itself (a calendar's columns, one
  without a title) is kept with them. A file whose first row is data has no names, and cannot be followed.
- **A row gone from the file stays in the table, unless its author asks for the
  trash.** Then a row that was there with a key, which no line of the file
  names, is deleted as a person deletes it: with `rows.delete` asked at each
  run, its line in the trail, and the trash to bring it back from. A line refused
  for another cell still names its row. Nothing is taken out when the file
  names no row at all or has every line refused, which are failures, or when
  one of its keys cannot be read. A row that cannot be deleted, a sealed one for instance, stays and is
  counted.
- **The file's value wins** in the fields it fills, at each run.
- **It asks `data.import` beside `automations.manage`,** when it is saved and
  at each run. The rows are written as its author, within their field and row
  rules, and the trail names the automation.
- **One import of an automation at a time.** A run that finds the one before it
  still reading fails and says so; the next one reads the newer file.
- **It is taken by the workers of imports and exports**, not by those of
  webhooks and automations: a long file holds none of them back.
- **The run keeps counts and the first 20 lines refused**, each with its line,
  its column and why, never its value. Lines refused beside others written do
  not fail the run; every line refused does.
- **The address is kept as it was given,** beside the addresses automations
  post to, and shown to those who may manage the table's automations. A
  redirect, a share link and a private network are treated as for an import
  made by hand.

## Rejected

- **A schedule of its own, in its own table.** It would have repeated what
  automations hold, and been a second place to look when a table changes by
  itself.
- **Remembering the file's fingerprint** to skip one that did not change. The
  rows would then keep what was changed by hand until the file changes, and
  take the file's values on that day: the same edit would last an hour or a
  month.

## Consequences

- An import reads the table's keys and compares each row found, at each run:
  an hourly one on a large table is a cost its operator sees.
- `data.import` joins what a run of an automation may ask. No role changes:
  those that manage automations in the shipped ones import already.
