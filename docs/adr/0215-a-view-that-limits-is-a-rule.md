# 0215 — A view that limits a member is a rule

- Status: Accepted
- Date: 2026-12-19
- Amends: 0016 (a rule that no longer reads), 0211 (who changes a listed view, and how it is read)

## Context

0211 lets a role on a table open only some shared views, and reads each as
a rule: its filter keeps rows, its hidden fields are hidden. The view kept
the rest of its life as a layout, and the two did not agree:

- A view that hides the field it filters by opened empty for the member
  limited to it, while the same member reached its rows with no view named.
- Whoever could change views could empty such a filter, and so open the
  table to someone they give no role to.
- A form shows no row, and has no filter: named in a list, it opened the
  whole table.
- Rules are read as one condition, so a listed view that no longer read
  closed the others with it. A filter emptied on screen closed its view.

## Decision

- **A listed view's filter is read on the values as they are**, as a row
  rule is, when its member opens it: on a page, a count, a widget, an
  export, a print, the API, a feed, a link's choices. Only the filter that
  is stored: one a request sends reads what its reader may see, so it
  answers no guess about a hidden field.
- **What a listed view lets out is changed by who manages the table's
  members.** For anyone else, its filter and its hidden fields, its
  deletion, its return from the trash and an earlier version of it are
  refused with `view_limits`. Its order, its widths, its colours and its
  name stay open, as 0198 has it for a view with a link.
- **A condition that does not read keeps no row, and takes nothing from
  the rest.** In an "or" the other branches stand; an "and" that lost one
  keeps nothing. A rule has no negation, so it never keeps more than it
  was set to. One rule over a deleted field is still empty.
- **A filter with no condition left is no filter.** A condition waiting
  for its value keeps no row for the members, where the view's own page
  ignores it: a view is saved while it is being changed, and it would
  open whole for that moment.
- **A form limits nobody.** A list refuses it, and one already stored
  reaches no row.
- **A list outlives the trash.** A view in the trash keeps its place in a
  rule saved meanwhile, and takes it up again when it is restored. One
  gone for good leaves the list at the next save. A caller that says
  nothing of the views changes nothing there.
- **The pages that watch a table are told** when a listed view lets out
  something else, as when the rule itself changes (a trigger on `views`).

## Consequences

- Someone who changes views and does not manage members copies a listed
  view to change it: the copy is theirs and limits nobody.
- A member limited to a view that hides the field it filters by adds no
  row there: the row would be outside their rule, and they cannot fill the
  field that would bring it in. A row rule on a hidden field does the same.
- On a client's table, a field kept in AnyGridDB's database (0046) is not
  in the query the client's engine runs, so a rule cannot read it: a
  member limited to a view that filters by one reaches no row.
- Administration's account of what a person reaches says a list narrows a
  role, and a group's page says it has a rule.

## Rejected

- **Freezing a listed view's filter in the rule.** A view is named so that
  the rule follows it. Two copies would disagree without a word.
- **Leaving a listed view to whoever changes views, and telling its
  members' manager.** The rows are read before the message is.
