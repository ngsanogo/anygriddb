# 0198 — Changing a linked view or a webhook requires the rights it exposes

- Status: Accepted
- Date: 2026-12-12

## Context

A view's public link opens with the rights of whoever made it, and shows
the view as it is now: its filter, the fields it does not hide, the fields
its form asks. Making the link asks for the right to publish, and to
export rows. Changing the view afterwards asked only for the right to
change views, which a member may hold while a rule hides some rows or
fields from them, or without the right to publish.

A webhook sends with the rights of whoever made it too, and anyone who
manages the table's webhooks may change its filter. An automation does
not have this gap: it runs as whoever last saved it.

## Decision

- **While a view has a link that opens, its filter, its hidden fields and
  its form are changed only by someone who could have made that link**:
  the permissions the link asks (`LINK_PERMISSIONS`), and no field or row
  rule on the table. Anyone else is refused with `view_linked`.
- **The rest of the view stays open to whoever may change views**: its
  order, its widths, its colours, its name. So does everything once the
  link is revoked or past its end.
- **It holds for an earlier version put back**, which is the same change.
- **With or without a link, a save never widens what the saver does not
  see.** What a view says of a field hidden from them is kept; where it
  cannot be, the save is refused. Whoever makes a link later finds the
  view as narrow as it was. An alternative of an "or" that they take out
  goes with the condition that held it back.
- **A webhook sends as whoever last said what it sends**, as an
  automation does: its events, its filter, the fields it watches, whether
  it carries values, its address. Its name, its headers and whether it is
  on change nobody's.

## Alternatives

- **A link that opens as whoever last changed the view, too.** It would
  empty itself when a member with fewer rights moves a column.
- **The link keeps the settings of the day it was made.** A link is
  shared so that it follows the view; its maker would have to make it
  again at each change, and send it again.
- **Refuse only what widens the view.** Whether one filter lets through
  more rows than another cannot be told in general, and a mistake there is
  a leak.
