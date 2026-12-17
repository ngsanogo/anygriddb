# 0211 — A member may open only some shared views

- Status: Accepted
- Date: 2026-12-17
- Amends: 0131 (an attribution on a table may narrow what it gives)

## Context

A view is a layout of a table: a filter, an order, the fields it shows.
Anyone who can read the table can open every shared view, and a read that
names no view reads the table. A member who should work in one layout can
still ask the table for the rest.

## Decision

- **A table attribution may name shared views.** Absent, or null, every
  shared view stays open. A list is those views only.
- **Roles still add.** One attribution that reads the table and names no
  list, including a role on the base, keeps every view. To limit someone,
  they hold no such attribution.
- **A read, an export, a print and a write follow one view of the list.**
  With none named, the first in tab order applies: its filter, and the
  fields it hides. Dropping that filter is refused.
- **A personal view cannot widen what the list shows.** It may stay, and
  shows a row only when one listed view shows it, and a field only when
  one listed view shows it.
- **A public link follows its author.** Making one, or opening one, for a
  view outside that author's list is refused.

## Consequences

- The column is `view_ids` on `attributions`, null today, so an upgrade
  changes no one's reach.
- A restore point and a base's backup keep the list, by each view's place
  among the table's shared views. A restore gives the role back opening no
  view, then names the views it makes again: a member never opens more of
  the new base than they did of the old.
- A write that names no view is held to the first listed view. A row that
  view does not show cannot be changed or deleted through it.

## Rejected

- **A new scope for a view.** Roles add. A scope that granted a view would
  give it on top of the table, which is the opposite of a limit.
- **Hiding the tab and still answering a read with no view.** The list
  would be a label. The read has to follow it.
