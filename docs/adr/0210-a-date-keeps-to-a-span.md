# 0210 — A date keeps to a span

- Status: Accepted (amends 0141)
- Date: 2026-12-17
- Amends: [0141](0141-a-fields-rules-on-its-values.md)

## Context

A number field already refuses a value outside a smallest and a largest,
and a short text a value that misses its length or its mask (ADR 0141).
A date and an instant took any day the calendar has. A birth date in the
next century, or an appointment a year before the clinic opened, was
stored, and someone downstream had to find it.

0141 left a date's range for later, beside a rule across fields and a
free regular expression. The range is the same rule the number already
has. The other two are not.

## Decision

1. **A date** takes an earliest and a latest day, each optional, bounds
   included, written `YYYY-MM-DD`. **An instant** takes them as instants
   with a zone, compared by the moment they name: `12:00-05:00` is later
   than `12:00Z`. The earliest is never after the latest.
2. **Checked where every value is checked**, as a number's bounds are.
   A value already stored stays until it is changed. One outside is
   refused as `value_out_of_range`, naming the bounds.
3. **Said where a value is typed**: the field's dialog, a form, the grid,
   and the API's description of a write (`Takes …`).

## Consequences

- Nothing to do when upgrading. No migration: the bounds live in the
  field's settings, and rows already stored are left as they are.
- An API client that sends a day a field now refuses gets
  `value_out_of_range`. A field with no bounds still takes any day.

## Rejected

- **A bound that moves**, such as "not before today". What the field
  accepts would change every day, and a row stored yesterday could no
  longer be saved unchanged.
- **A rule across several fields, a free regular expression, and rules
  on long text, e-mail, URL or phone.** 0141 left them, and none of them
  is this rule.
