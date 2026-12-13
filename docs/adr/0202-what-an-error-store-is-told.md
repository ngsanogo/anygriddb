# 0202 — What an operator's error store is told

- Status: Accepted (extends 0087)
- Date: 2026-12-13
- Relates to: 0018 (nothing leaves an instance by default), 0092 (what is
  set in Administration)

## Context

An administrator may name a Sentry-compatible store, where the instance
says that it failed. Two things made it of no use:

- Only a failure that reached the HTTP server's own handler was sent. A
  page reads and writes through procedures, which answer their failures
  themselves; so do the API, MCP, SCIM and the background tasks. A page
  could fail all day, and the store hear nothing.
- What was sent said "Error: internal", and nothing else. Every failure was
  the same one, without a place or a version.

The process log (0087) already holds each failure, whichever way it came,
with its kind, its code and the frames of its stack, and never its message,
which quotes the value that failed.

## Decision

- **The store is told what the log writes as an error.** It listens to the
  log, not to each way in: what comes to be logged is told, with nothing
  to add where it happens.
- **It is told no more than the log page shows.** The words of the line,
  without its numbers (a job's, a delay), so that a store groups them; the failure's
  kind, its code and its frames, and the same of its causes; the
  procedure, the background task, or the request's method and path, without
  its identifiers, its query or a secret it holds; the version and the
  commit. Not the message, the constraint, the client's address, the
  account, a header, or a value.
- **The same failure is told once a minute**, with how many times it was met
  in between. Five reports leave at once at most, and a store that answers
  429 is left alone for a minute. A report is not tried again: the log has it.
- **The store is read when the process starts**, and the one last read stays
  in use while the database is away. That outage is often the first failure of
  a process, and the one most worth hearing of.
- **A report that fails is a warning**, not an error, or it would report
  itself. The card in Administration says why.

## Rejected

- **Sentry's SDK.** It instruments the process, gathers what it finds
  around a failure (requests, variables, queries), and leaves it to a filter
  to take back what must not leave. Here nothing is gathered.
- **Failures met in a browser.** They are told by a page to an address anyone
  may call: whoever writes to it would write to the operator's store. They
  stay in the log, and in `anygriddb_client_errors_total`.
- **The failure's message, behind a switch.** The log does not have it either,
  and the reason is the same.

## Consequences

- A store fed until now by a few "Error: internal" receives one issue per
  failure, in its place in the code, with its release.
- A background job that failed for what its author gave it (a file that is
  not a table) is no failure of the instance, and is told no more. The
  `job.failed` event of a channel tells it, as before.
