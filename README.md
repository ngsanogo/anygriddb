# AnyGridDB

Edit your SQL tables like a spreadsheet, and keep a record of every change: who made it, when and why, who reviewed the row, and who signed it.

Open source, **MIT**, self-hosted, with no paid feature. On AnyGridDB's own PostgreSQL, or on the database you already run: PostgreSQL, MySQL, MariaDB, SQL Server, or Oracle.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/ngsanogo/anygriddb?sort=semver)](https://github.com/ngsanogo/anygriddb/releases/latest)
[![CI](https://github.com/ngsanogo/anygriddb/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ngsanogo/anygriddb/actions/workflows/ci.yml?query=branch%3Amain)
[![Quality gate](https://sonarcloud.io/api/project_badges/measure?project=ngsanogo_anygriddb&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=ngsanogo_anygriddb)

![A table of water samples, some of them locked, and one open beside it: its history shows a figure corrected from 84.0 to 8.4, by whom, when, and the reason given.](docs/images/row-history.png)

## Try it

One command, with Docker Engine and Compose (2.26+):

```sh
curl -fsSL https://github.com/ngsanogo/anygriddb/releases/latest/download/anygriddb-demo.yml |
  docker compose -f - run --rm -T demo
```

It starts an instance on your own machine, fills it with the made-up samples shown here, and says how to sign in at `https://localhost:3000` (the browser warns of its certificate, which it made itself). To remove all of it: `docker compose -p anygriddb-demo down --volumes`. More in [`docs/operations.md`](docs/operations.md#try-it-first).

## What it is for

Teams that share data they must answer for, and outgrew a spreadsheet: a laboratory, a hospital's data team, a research group, a public service.

- **Every change is kept.** The history of a row says who changed what, when, through what (a person, the API, an import, an automation), and the reason they gave. An earlier value is put back as a new change. In the bundled stack the application can add to this trail and has no right to rewrite it.
- **Rows are reviewed, locked, and signed.** Each table has its circuit: the states a row goes through, who may take each step, which fields it needs filled, whether a second person must take it, and whether it asks for a signature. AnyGridDB refuses any change to a sealed row.
- **Each person sees what they should.** Roles are given on a base or on one table. Rules hide a field, or keep it read-only, for one person or one group, on every row or on some, and choose the rows they reach. They hold on every surface, exports and the API included.
- **Your data stays in your database.** AnyGridDB reads a client's tables through a dedicated account, over TLS with the certificate verified by default, and never changes the definition of a table it finds there. Before it writes, it compares the row with what the person saw.
- **Changes made elsewhere are noticed.** When another application changes a row signed in AnyGridDB, the change is detected and the right people are told.

| A signed row                                                                                                                                 | A table's circuit                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![A signed row: its state, who signed it, when, and what the signature means, above its fields and its history.](docs/images/signed-row.png) | ![The circuit of a table: four states, Draft, Submitted, Locked and Signed, with what each allows, and the first of the steps between them.](docs/images/status-circuit.png) |

**Maturity.** AnyGridDB is at 0.x: a minor version may ask a step of an operator, which [`CHANGELOG.md`](CHANGELOG.md) says first. No third party has audited its security. Evaluate it yourself before trusting it with regulated or sensitive data. Whoever runs an instance stays responsible for their own regulatory obligations (notices to the people whose data it holds, retention, and the like): this repository ships no legal templates and claims no compliance with any regulation or standard.

## Features

In short; [`ROADMAP.md`](ROADMAP.md#done) says what works, area by area.

- **Your databases**: PostgreSQL, MySQL, MariaDB, SQL Server, and Oracle tables, read and edited where they live, one query per page in the engine that holds the rows. Tables of AnyGridDB's own are made in a client's database only where an administrator asks for them and its account was granted the rights ([`docs/sources.md`](docs/sources.md)). A refreshed copy when live queries are not welcome, which is also how an OpenSearch cluster and a database that speaks the MongoDB wire protocol are read (tested against FerretDB; MongoDB's own server is not in the test suite), two sources deprecated since 0.25 and removed in 1.0 unless someone needs them.
- **Grid**: virtualized rows and columns, keyboard navigation, copy and paste with spreadsheets, fill down, undo and redo, grouping, footers, and frozen columns.
- **Fields**: 31 types, with links, lookups, rollups, and formulas (94 functions) computed by the database that holds the rows. They mean the same on every engine, which a conformance suite checks; where an engine computes differently, the field says so.
- **Views**: grid, form, kanban, gallery, list, calendar, timeline, and map; personal and locked views; nested filters.
- **Collaboration**: live updates and presence, comments and @mentions, notifications, row history, and a trash that keeps what was deleted for 30 days.
- **Sharing**: owner, editor, commenter, and viewer roles per base or per table, given to people or to groups, and roles an administrator makes of their permissions (export, import, publish, delete apart), with field and row rules; public views, forms, and read-only bases, with a password and an expiry.
- **Data**: import of CSV, TSV, JSON, and Excel, and export to CSV, JSON, and Excel; an Airtable base or a workbook made a base; base backups, restore points, and templates.
- **Integrations**: a REST API with an OpenAPI 3.1 document per base, an [MCP server](docs/mcp.md) for the AI you run, scoped tokens, OAuth for applications, webhooks, and automations that run scripts of your own.
- **Dashboards**: metrics, charts, and a view's rows, computed by the database under each reader's rights.
- **Security**: Argon2id passwords, TOTP and passkeys, OIDC, SAML, and SCIM; an audit trail the application appends to and, in the bundled stack, has no right to rewrite (the role that owns the tables has, which an optional copy sent to a collector detects); row statuses and signatures; HTTPS for whoever signs in, and every connection AnyGridDB opens encrypted with the certificate verified, unless an administrator relaxes it for one client database, which Administration lists ([`SECURITY.md`](SECURITY.md#what-protects-an-instance)).
- **Administration**: accounts, the security policy, sources, the trails, and health in one place; support, auditor, account manager and source manager roles; an [administration API](docs/operations.md#the-administration-api) for an operator's scripts. An administrator who opens a base they are not a member of, or acts with a person's rights, gives a reason, and the people concerned are told.
- **Interface**: English source with a complete French locale, light and dark themes, on a phone and from the keyboard.

## Install

To run an instance people will use, install a release: the published
image, pinned by version and digest, as [`docs/operations.md`](docs/operations.md#install)
shows.

## Develop

The two ways below run this checkout; `main` is not a release.

Host development (AnyGridDB on the machine, PostgreSQL in Docker):

```bash
cp docker/.env.example docker/.env   # fill POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB, AUTH_ENCRYPTION_KEY
cp .env.example .env                 # fill DATABASE_URL and the same AUTH_ENCRYPTION_KEY
cd docker && docker compose -f compose.yml -f compose.dev.yml up -d db
cd .. && pnpm install && pnpm dev
```

Open http://localhost:3000, the development server on this machine; it forwards to the API, which serves HTTPS.

The full stack, in one image:

```bash
cd docker
cp .env.example .env          # every required value, no defaults for secrets
docker compose up -d --build
```

Open https://localhost:3000. Set `PUBLIC_URL` to the HTTPS origin people type.
HTTPS only (ADR 0029): your cert via `TLS_CERT_FILE` / `TLS_KEY_FILE`, or the
instance's own authority (fingerprint in the start log and Administration >
Health). A reverse proxy on the same machine may be allowed to forward in clear
([Behind a reverse proxy](docs/operations.md#behind-a-reverse-proxy)). Passkeys need a DNS hostname (or `localhost`) in `PUBLIC_URL`. TLS,
S3 files, and every other install detail: [`docs/operations.md`](docs/operations.md).

The first account administers the instance:
`docker compose exec app anygriddb install-token`. Creating a base requires a
second factor (TOTP, passkey, or email code where mail is set up).

## Layout

Two apps (`apps/web`, `apps/api`), three packages of code (`packages/core`,
`packages/db`, `packages/ui`) beside the compiler settings they share
(`packages/tsconfig`), and the install path (`docker/`): what each
owns is the table of [`CONTRIBUTING.md`](CONTRIBUTING.md#where-to-change-what).

## Principles

1. **MIT**
2. **No paid feature locks**
3. **Self-host first**
4. **OSI stack only** — see [`OPEN_SOURCE_POLICY.md`](OPEN_SOURCE_POLICY.md)

## Docs

### Operator

| Doc                                        | What                                                                 |
| ------------------------------------------ | -------------------------------------------------------------------- |
| [`docs/operations.md`](docs/operations.md) | Install, offline, upgrade, backup, managed DB                        |
| [`docs/integrations/`](docs/integrations/) | Notifications, heartbeats, metrics, errors and traces, health, OAuth |
| [`docs/sources.md`](docs/sources.md)       | Connecting a client database: accounts and TLS                       |
| [`docs/mcp.md`](docs/mcp.md)               | Connecting the AI you run through the MCP server                     |
| [`SECURITY.md`](SECURITY.md)               | How to report a vulnerability, and what protects an instance         |
| [`CHANGELOG.md`](CHANGELOG.md)             | What changes for those who run or use an instance                    |

### Contributor

| Doc                                              | What                                                 |
| ------------------------------------------------ | ---------------------------------------------------- |
| [`CONTRIBUTING.md`](CONTRIBUTING.md)             | Dev conventions, setup, tests, PR workflow           |
| [`TECH_STACK.md`](TECH_STACK.md)                 | What this tree uses                                  |
| [`ROADMAP.md`](ROADMAP.md)                       | What is done, known limits, what next                |
| [`OPEN_SOURCE_POLICY.md`](OPEN_SOURCE_POLICY.md) | License rules for dependencies and the default stack |
| [`NOTICE.md`](NOTICE.md)                         | Copyright notice and selected dependency licenses    |
| [`ACCESSIBILITY.md`](ACCESSIBILITY.md)           | Accessibility commitment and how to report a barrier |
| [Code of conduct](CODE_OF_CONDUCT.md)            | Expected behaviour in the project's spaces           |

### Architecture

| Doc                                  | What                                               |
| ------------------------------------ | -------------------------------------------------- |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | How the pieces fit and their contracts             |
| [`docs/adr/`](docs/adr/README.md)    | Decisions by domain, their costs, rejected options |

## License

[MIT](LICENSE). Copyright (c) 2026 Issa Sanogo.

## Trademarks

PostgreSQL, MySQL, MariaDB, Microsoft SQL Server and Excel, Oracle, MongoDB, FerretDB, OpenSearch, Airtable, Google Sheets, and the other product and company names in this repository belong to their owners. They are used only to say what AnyGridDB connects to, imports from, or works with. AnyGridDB is not affiliated with, endorsed by, or sponsored by any of them. The engine marks shown in the app are AnyGridDB's own drawings ([`NOTICE.md`](NOTICE.md#trademarks)).
