# 0012 — React Aria Components and a DOM grid

- Status: Accepted; amended by 0045, 0102
- Date: 2026-11-07

## Context

The target clients are regulated: audit trails, signatures, public sector.
The project's reading, which is not legal advice, is that accessibility is
asked of them: by the European Accessibility Act, in application since
June 2025, and by the RGAA for the French public sector. It takes
accessibility as a requirement of its own. The UI uses Radix primitives and
dnd-kit 6.

## Decision

- **[React Aria Components](https://react-spectrum.adobe.com/react-aria/)**
  (Apache-2.0) replaces Radix and dnd-kit. It brings, in one tested
  library:
  - dialogs, popovers, menus, and tooltips;
  - localized date and number fields, for date fields and the calendar view;
  - a combo box, for picking links;
  - accessible drag and drop, for kanban. A calendar's event is dragged by
    the pointer only; from the keyboard, its date is edited in the row's
    panel, which every view opens.
- **cmdk** stays for the command palette.
- **The grid stays a DOM grid**, virtualized with TanStack Virtual, with the
  ARIA grid pattern.
  - Selection moves to a store outside React state, so a selection change
    does not re-render the grid.
  - The React Compiler memoizes cells.

## Consequences

- `packages/ui` (about 560 lines) is rewritten.
- The grid component is restructured.

## Rejected

- **Base UI 1.0** (by Radix's authors). The shortest migration, but it
  covers less of a spreadsheet's needs: dates, localized numbers, and drag
  and drop.
- **A canvas grid** (Glide Data Grid, or a canvas table of our own).
  Faster raw rendering, but it breaks screen readers, text selection, and
  browser extensions.
