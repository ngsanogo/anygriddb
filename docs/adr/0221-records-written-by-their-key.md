# 0221 — Records are created or updated by a key field, in one call

- Status: Accepted
- Date: 2026-12-22
- Relates to: [0040](0040-mcp-server.md) (REST and MCP share their
  operations), [0112](0112-row-rules-hold-after-writes.md) (what a
  row becomes stays in its writer's rule), [0200](0200-compatibility-and-deprecation-from-1-0.md)
  (the public interfaces)

## Context

A program that keeps a table in step with another system knows its records
by that system's key: an order number, an address, a reference. The API
took a new record, or a change to a record named by the instance's own id.
Such a program had to read the table for each key first, tell the found
from the missing, and send two calls. Two runs at once both found a key
missing and made two rows, or one was refused and stopped. A failure
between the two calls left half a batch.

## Decision

- **`POST /api/v1/tables/{table}/records/by-key`, and the `save_records`
  tool, take a key field and up to 100 records.** A record whose value of
  the field a row already holds changes that row, its other fields kept;
  any other makes a row. The answer gives each record's id, in the order
  sent, and whether it was created.
- **The key is a field of unique values**, or the call is refused
  (`key_not_unique`). Its index says that one row at most holds a value,
  and is what settles two calls at once: the second meets the first's row,
  looks again, and changes it. Values compare as the index compares them:
  a number as a number, a text to the letter.
- **Every record gives the key a value, none twice.** An empty key would
  find whichever row was left empty.
- **All the records are written, or none is**, their links included: one
  transaction locks the rows to change, checks that each key is still held
  by the row found, changes them, adds the others, then asks the writer's
  rules of what every row has become.
- **It asks what a creation and an update ask**, and nothing is looser: a
  row the caller does not see is a value taken (`value_duplicate`), as it is
  for a creation, a sealed row refuses, a field that wants a reason wants
  one.
- **It has its own path** rather than a mode of `POST` or `PATCH`: those
  keep the bodies their clients were generated from, and the document
  offers it only on a table that has such a field.

## Consequences

- Sent again after a lost answer, a call finds the rows it made.
- A client's table is left out: its records are named by its own key
  already, and AnyGridDB does not hold which of its other columns are
  unique.
- Making a field unique is what opens the operation on a table. A table
  that holds a value twice must be cleaned first, as the field's setting
  says.
