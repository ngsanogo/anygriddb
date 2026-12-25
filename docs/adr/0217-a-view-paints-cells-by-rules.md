# 0217 — A view paints cells by rules

- Status: Accepted
- Date: 2026-12-19
- Relates to: 0144 (a field hidden on a row), 0153 (a view printed)

## Context

A view could colour the edge of a row, by a list field or by rules. It
could not paint a cell, nor change its weight, its slant, or its size
when a value crossed a threshold. The colour rules themselves never left
the server for a public link: the link is given the rows, not the
conditions that chose them.

## Decision

- **A view holds format rules beside its colour.** Each rule is a filter,
  the fields it paints (or the whole row), and a style: a fill among the
  ten option colours, bold, italic, a size. Twenty rules at most. For each
  part of the style, the first rule that matches and sets that part wins.
  A rule may stop the ones after it.
- **The application evaluates the rules on the rows it already holds**, as
  it evaluates a row's colour, once a row whatever the fields shown. A rule
  whose condition names a field the reader does not see is left out for
  that reader, so a fill cannot tell a hidden value. (Amended 2026-12-25:
  a rule that only paints such a field was left out too, and a field put in
  the trash took the paint off the others; it paints the fields left.) A
  rule whose condition names a field deleted for good goes whole: without
  that condition alone, an "and" would paint rows it left out.
- **A public link is given the style, never the rules.** The server
  computes the style of each shown field and attaches it to the row. A
  rule whose condition reads a field the link does not show paints nothing.
- **The selection and the cell being edited keep their own look.** The
  form being filled is not painted. An export stays the values.

## Consequences

- The setting is a new key of the view's configuration. No migration.
  An older version drops a key it does not know, and a save from it can
  drop the rules.
- Whoever may change a view may change its format rules. A save by
  someone who does not see a field puts back the rules that name it.
- A print of the view draws the same fill and the same weight: it reads the
  fields the rules ask about besides those it prints, and its search does
  not look in them.

## Rejected

- A free colour or a free typeface: the option colours already contrast
  in both themes, and the notebook's type stays.
- Sending the rules to a public link and evaluating them there: the
  conditions would travel with the rows.
- Painting only the grid: a card, a record, a print, and a public link
  show the same cells.
