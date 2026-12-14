# 0206 — A source is a database that speaks SQL

- Status: Accepted
- Date: 2026-12-14
- Supersedes: 0088 (stores read from a copy), 0104 (two of them kept)
- Relates to: 0005 (one read engine, a conformance suite), 0034 (synced
  tables, which stay), 0106 (a migration asks before any runs), 0107 (a
  SQLite file, taken out before them), 0200 (compatibility from 1.0)

## Context

A MongoDB or FerretDB database and an OpenSearch cluster were read from a
copy, whole, every hour. They shared little with the five engines read where
they live: nothing was written to them, no link followed their rows, a
field's type was guessed from a sample, and a value that did not fit it read
empty.

They cost more than they gave. Each had its own client, sign-in, listing and
paging; one brought eleven packages into the image. The form of a source, the
panel of its tables, the engine a table names, the seals and the refresh each
held a case for a source that is not like the others. Version 0.25.0 said
they would leave in 1.0 unless someone relied on them, on the form itself and
in the guide. Nobody wrote.

From 1.0, what is public is kept six months after it is deprecated (ADR
0200): what is not meant to stay leaves before.

## Decision

- **Five engines can be a source**: PostgreSQL, MySQL, MariaDB, SQL Server
  and Oracle, each on the conformance suite. Another joins them on that
  suite, with a record of its own, or not at all.
- **A copy is a choice, never the only way.** A client's table is read live
  unless an administrator has it copied (ADR 0034). That copy has the types
  the client's table has, so nothing in it is left out, and the count of what
  was goes from the catalog.
- **An instance that declares such a source is not upgraded over it.** The
  migration refuses while one is declared, before anything changes (ADR
  0106), and says what to do with the version before: export the rows to
  keep, delete the tables, then the sources. Nothing deletes a base's tables
  for its owners.

## Consequences

- An operator who has such a source exports its tables, or stays on 0.28
  until they have. A file exported is imported as a table of AnyGridDB's own.
- The rows of such a store still come in by the API or by an import, from
  whatever reads it.
- One way to read a client's table, whose cases are the engine's SQL alone.

## Rejected

- **Turning each copy into a table of AnyGridDB's own during the upgrade.**
  It would stop following its store without anyone having chosen it, and its
  views, rights and automations would go on as if it did.
- **Keeping them, deprecated, through 1.x.** Six months at least of tests,
  clients and cases for sources nobody is known to use.
