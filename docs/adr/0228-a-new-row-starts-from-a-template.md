# 0228 — A new row may start from a template

- Status: Accepted
- Date: 2026-12-23

## Context

Rows of a kind start alike: a bug has its status, its priority and the same
outline to fill, a visit its checklist. People kept an example row to
duplicate, which counts in every total, shows in every view and takes with it
what belonged to that row alone.

## Decision

- **A template belongs to its table**: a name, and values by field. It is no
  row: no view, count, export or link shows it.
- **Whoever adds rows sees the table's templates** beside "Add a row". The new
  row is then an ordinary one, written with its author's rights, and keeps no
  tie to the template. What the template says goes before what the view's filter
  would have given the row.
- **It is written with `views.manage`**, from nothing or from a row: it is a
  way of working on the table, as a shared view is, and not its structure.
- **It holds what a person types or picks.** No file, which belongs to the cell
  that holds it; no link, which is set on a row that exists; nothing computed;
  nothing of a field of unique values, which would serve once.
- **A field hidden from its reader is left out of what they are told**, and what
  the template puts there is kept when they change the rest. Whoever is limited
  to some views (ADR 0211) is told of no template and writes none: it would name
  fields outside those views.
- **A value its field no longer takes is left out when the template is read**,
  rather than refused when the row is added: an option goes, a field changes
  its type, a person leaves the base. An option renamed is followed, as the rows
  follow it. A field deleted for good takes its values out of the templates, so
  that another made under its name fills nothing.
- **The change trail names the fields** a template fills, never their values:
  it is read by people from whom a field may be hidden.
- **A copy of the table and a base's file carry its templates**, less the
  people they name, who may not be in the other base.
- **Fifty templates a table**, a list one reads.
- **TableurDB's own tables only.** A client's database gives a new row its own
  defaults.

## Rejected

- **A row marked as a template.** Every read, count, total, export and rule
  would have to leave it out, and one that forgot would count it.
- **A view that holds the values.** Two templates of the same rows would be two
  views of them.
- **The values beside the table's settings.** Two people writing two templates
  would each write over the other's.

## Consequences

- A place that stores a field's name joins those a field's deletion cleans.
- The API and automations write the values they want, and read no template.
