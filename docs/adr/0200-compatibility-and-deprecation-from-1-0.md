# 0200 — Compatibility and deprecation policy from 1.0

- Status: Accepted
- Date: 2026-12-12
- Amends: [0048](0048-versions-and-releases.md)

## Context

ADR 0048 keeps the product at `0.x` until its API and its schema are
stable, with no promise of compatibility: a minor version may break what an
operator or a script relies on, and says so in its notes. Someone who
chooses a tool for an organisation asks what will still work in a year, and
what warning they will get. 1.0 has to answer both, and say which parts the
answer covers.

## Decision

These rules hold from 1.0.0 on. Until then, ADR 0048 applies.

- **Data is never lost by an upgrade, whatever the version.** This holds
  today and is not part of what a major version may change. An instance on
  any 1.x upgrades to any later 1.x in one step, and the last 1.x upgrades
  to 2.0.
- **The public interfaces**, which change in an incompatible way only in a
  major version:
  - the REST API under `/api/v1`, the administration API and SCIM, with
    their error codes;
  - the MCP tools' names and parameters;
  - the payloads of webhooks and their signature;
  - the `anygriddb` commands, their options and exit codes;
  - the environment variables;
  - the Compose files' services and volumes, and the files a release
    carries;
  - the formats an instance exports and imports back: base snapshots and
    backups.
- **An addition is not a break:** a new field in an answer, a new optional
  parameter, a new error code for a new refusal, a new event. A client
  ignores what it does not know.
- **Everything else may change in any version:** the calls between the web
  app and its server (`/trpc`, `/ws`), the tables of AnyGridDB's own
  database, which are read through the API, the interface, and the names of
  log lines and metrics, whose changes the notes still list.
- **Deprecation comes first.** What a major version removes was announced
  as deprecated in a minor version at least six months before, in the
  changelog under "Deprecated", with what replaces it. An environment
  variable or a command that is deprecated says so in the log when it is
  used.
- **Security is the one exception.** A behavior that exposes data may
  change in any version. The notes say so first.
- **Fixes go to the latest version.** Upgrading within 1.x being safe, no
  older minor version is maintained beside it.

## Consequences

- The integration suite already migrates the catalog of every published
  release to the code under test, on each change. The releases of 1.x stay
  in that list until 2.0 at least.
- An incompatible change to a public interface waits, or comes as an
  addition beside what exists.
- Operators choose when to upgrade without reading for traps, and still
  read the notes before a major version.

## Rejected

- **A long-term support branch.** One maintained version is what the
  project can keep correct; a second one that receives fixes late is worse
  than an upgrade that is safe.
- **Promising the schema of AnyGridDB's own database.** Its tables carry
  the access rules and the audit trail, which a direct read or write would
  pass by. The API is the contract.
- **A shorter notice.** Three months is less than many organisations take
  between two maintenance windows.
