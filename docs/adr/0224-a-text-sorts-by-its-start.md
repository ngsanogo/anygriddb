# 0224 — A text sorts by its first 500 characters

- Status: Accepted
- Date: 2026-12-23
- Amends: 0195

## Context

ADR 0195 gave a view's sort an index of the field's value, a text whole and
in lowercase. PostgreSQL holds some 2,700 bytes of one row in such an index,
once compressed, and refuses the row past that. A field some view sorted by
therefore refused texts its own limit allows (4,000 characters, 20,000 for a
long text): 1,000 characters of Japanese, a certificate, 12,000 characters of
prose. The write failed as an internal error. A table that already held such
a text never got its index.

## Decision

- **TableurDB's own reads order a text by its first 500 characters**, in
  lowercase, an empty one as no value. The index holds exactly that: 2,000
  bytes at most, whatever the text.
- **Rows alike that far keep the order people gave them**, as rows of one
  value do. Groups are still told apart by their whole value.
- **A migration drops the indexes that held whole texts.** The start asks for
  the task that builds them again, rather than wait for its next hour; a
  large table's are its owner's to build, as in ADR 0195.
- **A field of unique values still indexes its texts whole**, since two that
  differ only at their end are two values. One too long for that index is
  refused by name (`unique_value_too_long`).

## Rejected

- **No index for a long text.** A short text field takes 4,000 characters,
  which pass the limit as well.
- **Dropping the index when a write meets the limit.** One pasted text would
  make every page of the view sort its table again.
- **A digest as the index of a unique field.** It would take any length, for
  keys nobody can read, and would rebuild the index of every such field.

## Consequences

- Two texts that part only after their 500th character no longer sort by what
  follows.
- After the upgrade, a view of a large table sorted by a text reads as it did
  without an index until the owner's build has passed.
- A client's PostgreSQL is read in the same order; the other engines keep
  theirs.
