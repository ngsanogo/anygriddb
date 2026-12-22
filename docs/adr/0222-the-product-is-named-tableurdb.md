# 0222 — The product is named TableurDB, and its schema begins anew

- Status: Accepted
- Date: 2026-12-22
- Amends: [0004](0004-kysely-and-sql-migrations.md) (the first migration),
  [0207](0207-one-signature-for-what-leaves.md) (the headers of before 0.29.0),
  [0090](0090-a-base-held-in-a-source.md) (how a base's schema is named)
- Relates to: [0106](0106-a-migration-asks-before-any-runs.md),
  [0200](0200-compatibility-and-deprecation-from-1-0.md)

## Context

The product was named AnyGridDB up to 0.31. Its name, or a prefix made from
it, was in what people see, in what operators type, in what programs read,
and in what an instance stores: the columns of every table, two hundred
functions and triggers, the session settings the change trail is written
from, the words each secret's key is made from, the certificates, the tokens.

Two ways were built and measured. One kept every former name readable, for
good in places: a second name for each setting, header, token, cookie, role
and lock, and a migration of the whole database. The other keeps none.

## Decision

**0.32.0 is a beginning. Nothing in it knows the former name.**

- **One name everywhere**: `tableurdb` in what is shown, typed and read, and
  `tableurdb_` before each column, function, trigger, policy and table the
  product keeps for itself. No abbreviation of it stands in their place; the
  tokens alone begin with `tdb`, which must stay short.
- **One schema to start from.** `0000_schema.sql` holds what the two hundred
  migrations before it made, compared with them object by object on
  PostgreSQL 16 and 18. The next migration is 0001.
- **A database made before 0.32.0 is refused, untouched.** The migrator
  tells it from its first migration, says so, and changes nothing: the
  version that made it still opens it. A base comes over as its exported
  file, whose kind is renamed by hand.
- **What served only those databases goes**: the move from PostgreSQL 17,
  the roles as they stood before they added up, the adoption of an earlier
  tool's record of migrations, and the headers of outbound calls that were
  to leave in 1.0.0.

## Why not carry them over

The product is young, and a second name costs for as long as it is read:
each reader of a token, a setting or a trail has two cases, each test two
catalogs, and whoever reads the code meets a name that means nothing to
them. The price of a beginning is paid once, and is lowest now.

## Consequences

- An instance of 0.31 or before stays on its version, or is installed again.
- From 0.32.0 on, an instance is upgraded without loss, as ADR 0106 has it:
  this is not a precedent.
- The changelog's sections and the records before this one keep the former
  name: they are history.
