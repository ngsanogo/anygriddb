# Connecting a client database

AnyGridDB shows the tables of a PostgreSQL, MySQL, MariaDB, SQL Server or
Oracle database as a grid, and reads and writes their rows where they live
(ADRs 0006, 0026). This guide is for two people: whoever runs the AnyGridDB
instance, and whoever administers the database, called the DBA here.

- [Connect a database, step by step](#connect-a-database-step-by-step)
- The account and TLS on each engine: [PostgreSQL](#postgresql-13-or-later),
  [MySQL and MariaDB](#mysql-8016-or-later-and-mariadb-106-or-later),
  [SQL Server](#sql-server-2017-or-later), [Oracle](#oracle-19c-or-later)
- [When the connection is refused](#when-the-connection-is-refused)
- [Let people change rows](#let-people-change-rows)
- [Fields AnyGridDB adds](#fields-anygriddb-adds)
- [Changes made elsewhere](#changes-made-elsewhere)
- [Read a copy instead](#read-a-copy-instead)
- [When the DBA changes a table](#when-the-dba-changes-a-table)
- [A base held in a source](#a-base-held-in-a-source)
- [Statuses and signatures](#statuses-and-signatures)
- [How AnyGridDB uses the database](#how-anygriddb-uses-the-database)
- [Stores that speak no SQL](#stores-that-speak-no-sql)

## Connect a database, step by step

1. **The DBA makes an account for AnyGridDB**, and nothing else, with the
   right to read the tables to show. The statements are below, engine by
   engine. An administrator's account is refused: a PostgreSQL superuser; a
   MySQL or MariaDB account with any grant on `*.*` but `USAGE`; a SQL Server
   `sysadmin`, `db_owner`, or holder of `CONTROL`; an Oracle account with
   `DBA` or `SYSDBA`.
2. **The DBA turns TLS on**, with a certificate that names the host as
   AnyGridDB reaches it. The engine's section says how.
3. **The operator allows the host** in `docker/.env`, then applies it with
   `docker compose up -d` from that folder:

   ```sh
   ANYGRIDDB_SOURCES_ALLOWED_HOSTS=erp-db.example.org,*.db.example.org,10.0.0.0/24
   ```

   Names, `*.` domains, addresses and ranges, separated by commas. Empty, no
   source can be reached at all.

4. **An administrator declares the source**: Administration › Sources ›
   **Add a source**. A source manager may do it too (ADR 0126). The form
   takes the engine, the database, the host, the account and its password,
   and the certificate of the authority that signed the server's: your
   internal authority's, or the server's own when it signed itself. Left
   empty, the public authorities are trusted. **Test the connection** says
   what is wrong before anything is saved.
5. **The administrator chooses the tables**: **Tables** on the source's line,
   tick the ones to show, choose the base, **Expose**. Their rows stay in the
   database. The list holds what the account may read, up to 2,000 tables; a
   search reaches the others.

## PostgreSQL (13 or later)

```sql
create role anygriddb login password '…';
grant connect on database erp to anygriddb;
grant usage on schema public to anygriddb;
grant select on public.customers, public.invoices to anygriddb;
```

For every table of the schema, those made later included:

```sql
grant select on all tables in schema public to anygriddb;
alter default privileges in schema public grant select on tables to anygriddb;
```

The default privileges hold for tables made by the role that runs the
statement.

TLS: `ssl = on` in `postgresql.conf`, with `ssl_cert_file` and
`ssl_key_file`. Then a line in `pg_hba.conf` for where AnyGridDB calls from,
before any wider line that would refuse it, and `select pg_reload_conf();`:

```
hostssl  erp  anygriddb  10.0.0.0/8  scram-sha-256
```

Each transaction sets its own session, whatever the role or the database
sets (`ALTER ROLE … SET`): UTC, ISO dates and intervals, hex bytes,
`standard_conforming_strings = on`, read committed, `jit = off`.

A pooler such as PgBouncer may stand before the server, in session or in
transaction mode: nothing is kept from one transaction to the next. TLS is then
the pooler's (`client_tls_sslmode`), with a certificate that names its host.
Give the source no more connections than the pooler lends this account.

## MySQL (8.0.16 or later) and MariaDB (10.6 or later)

Choose the engine the server really is: it is checked, and the two differ.

```sql
create user 'anygriddb'@'%' identified by '…' require ssl;
grant select on erp.customers to 'anygriddb'@'%';
grant select on erp.invoices to 'anygriddb'@'%';
```

`%` lets the account in from any host; `'anygriddb'@'10.0.0.%'` narrows it,
in every statement that names the account.

TLS: `ssl_cert` and `ssl_key` in the server's configuration, and
`require_secure_transport = ON` to take nothing else. The certificate MySQL
makes by itself names no host: replace it.

The time zone tables are needed:

```sh
mysql_tzinfo_to_sql /usr/share/zoneinfo | mysql -u root mysql
```

Each session sets its own character set (`utf8mb4`), SQL modes and UTC, in
place of the server's and of `init_connect`: a mode such as
`EMPTY_STRING_IS_NULL` or `PAD_CHAR_TO_FULL_LENGTH` does not change what
AnyGridDB reads or writes.

- `tinyint(1)` shows as a checkbox, `enum` as a single select.
- `TIME` shows as text, longer than a day or negative included; binary and
  blob columns as `0x` and their first 1,000 bytes in hexadecimal.
- A text is filtered and sorted by its column's collation: the usual ones
  take `e` for `É`. Use a `_bin` or `_as_cs` collation to tell them apart.
  Formulas always compare by code point.
- A link between tables needs `FOREIGN KEY … REFERENCES`: an inline
  `REFERENCES` is ignored by the engine.
- MariaDB's `JSON` shows as a long text to a read-only account. It is a
  `LONGTEXT` in `utf8mb4_bin`, filtered and sorted by bytes. MySQL's `JSON`
  is filtered and sorted by `utf8mb4_unicode_ci`; joined to a text field by a
  formula, by that field's collation, as a list's text and `RECORD_ID()` are.
- `SQRT`, `EXP`, `LN`, `LOG` and `POWER` give 15 significant digits
  (ADR 0027).

## SQL Server (2017 or later)

A SQL login: Windows authentication is not supported.

```sql
create login anygriddb with password = '…';
use erp;
create user anygriddb for login anygriddb;
grant select on schema::dbo to anygriddb;
```

TLS: give the server a certificate that lasts and force encryption, in
`mssql.conf` on Linux:

```ini
[network]
tlscert = /etc/ssl/certs/mssql.pem
tlskey = /etc/ssl/private/mssql.key
forceencryption = 1
```

AnyGridDB connects in TDS 7.4, TLS required and the certificate verified,
never in strict encryption (TDS 8.0): a server set to accept strict
connections only cannot be a source (ADR 0026). SQL Server has no read-only
transaction: the account's grants are what keeps a read a read.

- `money` and `smallmoney` keep four decimals; `datetime2(7)` and
  `datetimeoffset(7)` their seven fractional digits.
- A `varchar` holds its code page only: use `nvarchar` or a `_UTF8`
  collation for other letters.
- Time zones go by their Windows names. Numbers hold 38 digits at most;
  `SQRT`, `EXP` and their like give 15 significant digits where the field
  says so.
- The choices of a check constraint are read only with the right to see the
  definition:

  ```sql
  grant view definition on dbo.orders to anygriddb;
  ```

## Oracle (19c or later)

Nothing to install: AnyGridDB speaks to the listener itself. The form takes
the **service name**.

```sql
create user anygriddb identified by "…";
grant create session to anygriddb;
grant select on erp.orders to anygriddb;
```

TLS: a listener on TCPS, port 2484 by custom, not the one in clear on 1521.
Paste its authority's certificate. No certificate is asked of AnyGridDB: set
`SSL_CLIENT_AUTHENTICATION = FALSE`.

Each session sets its own, whatever the database or a logon trigger sets:
UTC, the Gregorian calendar, a dot before decimals, texts compared by code
point, literals as written (`CURSOR_SHARING = EXACT`).

| On Oracle                                                   | In AnyGridDB                                                                                                    |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| An empty text                                               | `''` is NULL                                                                                                    |
| A text's length                                             | 4,000, or 32,767 where the server is set to extended; longer shows blank, noted                                 |
| `NCHAR` or `NVARCHAR2` beside a text in `IF` or `SWITCH`    | the results become national texts; another text past 2,000 characters (16,000 extended) shows blank with a note |
| `NUMBER`                                                    | keeps no scale: `7.50` shows `7.5`; `NUMBER(p)` refuses decimals                                                |
| `NUMBER(1)`, `BOOLEAN`                                      | a checkbox when constrained to 0 and 1                                                                          |
| `DATE`                                                      | a day; writing the day keeps the time it held. Use `TIMESTAMP` to show a time                                   |
| Formulas with a regular expression                          | refused: no lookahead, and `$` matches before a last line break                                                 |
| `RAW`, `BLOB`, intervals, `ROWID`, `XMLTYPE`, spatial types | a read-only text; `JSON`, a read-only long text                                                                 |

## When the connection is refused

| The form says                              | What to look at                                                                                                                                                                                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| This host is not allowed                   | `ANYGRIDDB_SOURCES_ALLOWED_HOSTS` names neither this host nor its domain or range (step 3)                                                                                                                                                               |
| Source unreachable                         | `ENOTFOUND`: the name does not resolve from AnyGridDB's container. `ECONNREFUSED`: nothing listens on that port. `ETIMEDOUT`: nobody answers, most often a firewall                                                                                      |
| The source does not offer TLS              | TLS is off on the server, or the port is its listener in clear (Oracle's 1521). `…PROTOCOL…` after it: the server's TLS is older than 1.2                                                                                                                |
| The source's certificate is not trusted, … | `ERR_TLS_CERT_ALTNAME_INVALID`: the certificate does not name this host. `CERT_HAS_EXPIRED`: renew it. `CERT_TOO_WEAK`: make one with a key of 2,048 bits or more, signed with SHA-256. Any other: paste the certificate of the authority that signed it |
| This text is not a whole certificate       | What was pasted lost a line, or is not a PEM certificate                                                                                                                                                                                                 |
| The server does not let AnyGridDB in       | No line of `pg_hba.conf` takes this account, on this database, from the address shown; on MySQL and MariaDB, no account is open to that address. The address is AnyGridDB's, as the server sees it                                                       |
| Sign-in refused                            | The account or the password. MySQL and MariaDB say the same of an account that exists for another host only                                                                                                                                              |
| Database not found on the source           | The database's name; on Oracle, the service's                                                                                                                                                                                                            |
| This account is an administrator           | Make an account for AnyGridDB alone (step 1)                                                                                                                                                                                                             |
| The server has no time zone tables         | Load them: [MySQL and MariaDB](#mysql-8016-or-later-and-mariadb-106-or-later)                                                                                                                                                                            |

**A server that cannot speak TLS** may be reached in clear once an
administrator of the instance allows it for that source and confirms the risk
(ADRs 0139, 0140): the password and every row then travel readable. The
sources' page keeps a warning while such a source exists, and
Administration › Security › Relaxed requirements lists it, says who allowed
it, and takes it back. `ANYGRIDDB_SOURCES_ALLOW_PLAINTEXT=true` connects
every source without TLS: for development only.

## Let people change rows

Off until two people say yes (ADR 0028): the DBA grants the right, then an
administrator ticks **Edit rows**, **Add rows** or **Delete rows** under the
table, in the source's **Tables**. The table needs a primary key. A right
granted on some columns opens those and leaves the others read-only.

```sql
-- PostgreSQL
grant update (status, issued) on public.invoices to anygriddb;
grant insert on public.customers to anygriddb;
grant usage on sequence public.customers_id_seq to anygriddb;
```

```sql
-- MySQL, MariaDB
grant update (status, issued) on erp.invoices to 'anygriddb'@'%';
grant insert on erp.customers to 'anygriddb'@'%';
```

```sql
-- SQL Server
grant update on dbo.invoices (status, issued) to anygriddb;
grant insert on dbo.customers to anygriddb;
```

```sql
-- Oracle
grant select, update (status, issued) on erp.invoices to anygriddb;
grant select, insert on erp.customers to anygriddb;
```

- A change is written only if the row still holds what the person saw, under
  a lock on the row. It leaves three lines in the history: asked, applied,
  confirmed.
- Changes made by other applications are not in that history.
- A number with more decimals or digits than its column takes
  (`numeric(10,2)`, `number(12)`, `money`) is refused
  (`source_value_invalid`), never rounded by the engine.
- A statement that changes no row, as under a trigger that returns NULL or a
  rule that does nothing instead, refuses the change
  (`source_write_ignored`).
- An import writes the same way, and says line by line what the database
  refused.

## Fields AnyGridDB adds

People can add fields of their own beside a client's columns, even on a table
they cannot change. The client's tables are never altered: the fields are
kept in a schema the DBA gives AnyGridDB (ADR 0032), one table there for each
exposed one. Name it in the source's form, **Schema kept for AnyGridDB**.

```sql
-- PostgreSQL
create schema anygriddb_side;
grant usage, create on schema anygriddb_side to anygriddb;
```

```sql
-- MySQL, MariaDB: a database of its own
create database anygriddb_side;
grant create, alter, select, insert, update, delete
  on anygriddb_side.* to 'anygriddb'@'%';
```

```sql
-- SQL Server: CREATE SCHEMA is alone in its batch
use erp;
GO
create schema anygriddb_side;
GO
grant create table to anygriddb;
grant alter, select, insert, update, delete
  on schema::anygriddb_side to anygriddb;
```

```sql
-- Oracle: the account's own schema, named in capitals (ANYGRIDDB)
grant create table to anygriddb;
alter user anygriddb quota 100m on users;
```

**Without such a schema**, the fields are kept in AnyGridDB, by the row's key
(ADR 0046). They filter a view (conditions joined by AND, up to 1,000 rows
found), and cannot sort or group it; formulas, automations and rules do not
read them. A field stays where it was made.

## Changes made elsewhere

AnyGridDB can watch a table for the changes other applications make, show
them in open grids and tell webhooks and automations of them
(`source: external`, ADR 0031). Under the table, in the source's **Tables**:
**Changes made elsewhere**. The table needs a primary key.

**By a column that changes with the row**, a date or SQL Server's
`rowversion`. Index it. Rows added or changed are seen, rows deleted are not.

```sql
-- PostgreSQL: clock_timestamp(), not now(), which is when the
-- transaction began
alter table public.orders
  add column updated_at timestamptz not null default clock_timestamp();
create function touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger touch_updated_at before insert or update on public.orders
  for each row execute function touch_updated_at();
```

```sql
-- MySQL, MariaDB
alter table erp.orders add column updated_at datetime(3) not null
  default current_timestamp(3) on update current_timestamp(3);
```

```sql
-- SQL Server
alter table dbo.orders add rv rowversion;
```

**By SQL Server's Change Tracking**, which sees deletions too:

```sql
alter database erp set change_tracking = on
  (change_retention = 2 days, auto_cleanup = on);
alter table dbo.orders enable change_tracking;
grant view change tracking on dbo.orders to anygriddb;
```

Keep the retention longer than AnyGridDB may be stopped.

AnyGridDB's own writes are not told twice: each reads the column back before
it commits, and under Change Tracking its statements carry the context
`0x616e79677269646462` (`anygriddb`). A change made after one of them is
told. A row dated ahead of the engine's clock is told once, and the page
warns when it is more than a day ahead.

## Read a copy instead

For a DBA who wants no live queries: under the table, in the source's
**Tables**, set **Reading** to **Copy in AnyGridDB**, and how often it is
refreshed (ADR 0034). The table is then read-only, and stays live until its
first copy is made.

- A refresh reads 1,000 rows at a time, in short read-only transactions, up
  to 1,000,000 rows. It tells open grids, webhooks and automations what was
  added, changed and deleted; no other watch is needed.
- **Incremental** reads only the rows whose change column moved
  (`updated_at`, `rowversion`), and everything once every 24 refreshes, or as
  many as you set, to see deletions. On a date, a pass stops at the engine's
  clock, copies rows dated ahead without moving its mark, and reads the last
  two minutes again for late commits; on a `rowversion`, it stops short of
  open transactions.
- A link from a copied table to one still read live shows empty: copy both.

## When the DBA changes a table

**Refresh fields**, under the table in the source's **Tables**, or in the
grid that says the table changed. A new column becomes a field, and a link
when the table its foreign key names is exposed. A column whose type changed
changes its field; the lists of an enumeration or a check constraint follow.
A dropped column's field goes to the trash. A new primary key is followed;
without one, the table becomes read-only.

## A base held in a source

A base may keep the tables people make in it in a client's PostgreSQL, MySQL,
MariaDB or SQL Server database rather than in AnyGridDB's (ADR 0090): an
administrator chooses it when the base is made, **Where the tables live**.
Not on Oracle, nor in a store read from a copy. AnyGridDB makes a schema (a
database on MySQL and MariaDB) named `ag` and 26 characters, and needs the
right to:

```sql
-- PostgreSQL
grant create on database erp to anygriddb;
```

```sql
-- MySQL, MariaDB: ag and 26 underscores
grant all on `ag__________________________`.* to 'anygriddb'@'%';
```

```sql
-- SQL Server
grant create schema to anygriddb;
grant create table to anygriddb;
```

On MySQL and MariaDB each `_` stands for one character: the grant reaches the
names AnyGridDB gives and none of the server's that only starts with `ag`
(`ag%` would give `agenda` too).

- A failure makes neither the base nor the schema.
- A stored field is a column; a formula or a button stays in AnyGridDB.
  Multiple select, duration, collaborator, attachment, links, lookups,
  rollups, and who made or changed a row and when, are not offered there.
- Members, views, dashboards, files, comments and history stay in AnyGridDB.
- Renaming the base does not rename the schema. A base made there starts
  empty: no starting point is applied.
- Deleting a field or a table for good drops its column or table. Deleting
  the base for good keeps the schema, unless an administrator types its name.
- Tables the client already had are never altered.

## Statuses and signatures

A row of a client's table can have a status and be signed (ADRs 0033, 0137).
All of it is kept in AnyGridDB; the table needs a primary key, and nothing is
added to it. Each table has its own circuit, the compliance one until it is
changed.

- What a state forbids (a change, some fields, a deletion) is refused through
  AnyGridDB. Other applications can still change the row.
- A sealing state keeps a SHA-256 of the row's stored fields, `updated_at`
  and `rowversion` included. Every 5 minutes, or at the watch's pace when the
  table is watched, the row is compared with it. A row that no longer matches
  is marked in the grid, and those who moved or signed it are told, as are
  the owners; it has to leave the sealed state before it takes a new one.
- AnyGridDB installs no trigger. A DBA who wants other applications stopped
  writes their own.

## How AnyGridDB uses the database

- **Reads** hold to the source's limits, set in its form: the time of a query
  and the number of connections. They run in a read-only transaction where
  the engine has one.
- **Every wait is bounded**: for a lock on a row or on a table's definition
  (an `ALTER TABLE`, a `LOCK TABLES`), the query's limit and 10 seconds at
  most; for a free connection, 10 seconds; for a server that stops
  answering, the limit and 5 seconds more, then the connection is closed.
- **A date and time without a zone** is read in the source's, UTC unless the
  form says otherwise, whatever the year. On MySQL and MariaDB, outside 1970
  to 2037, its offsets come from the instance's own data (ADR 0187).
- **A read replica** may be named in the form, with its password typed even
  when it is the primary's; its host must be allowed too. Grids and the API
  read it. When it does not answer, they read the primary, and the replica is
  tried again every 30 seconds without holding anyone up. Writes go to the
  primary, and so do the reads that decide them, seals and their checks, and
  the reading that confirms a write: a replica may be behind.
- **A host taken off the allowed list** is cut off at once: live tables and
  bases held there are refused until it is allowed again, their fields and
  views kept; copied tables go on showing their last copy, and their
  refreshes fail. The sources' page says how many tables that touches.

## Stores that speak no SQL

**Deprecated since 0.25.0**: they work as before, and 1.0 is to leave them
out. If you rely on one, say so in an issue: what is used is kept.

They are read from a copy only (ADR 0088): each table whole, 1,000 rows at a
time, every hour unless set otherwise, up to 1,000,000 rows. Nothing is ever
written to them, and they have neither a schema for AnyGridDB nor a replica.
A field's type is worked out from the rows; a value that does not fit it reads
empty and is counted; **Refresh fields** works the types out again. A list
shows 1,000 tables.

### The MongoDB wire protocol

Tested on FerretDB 2, which speaks MongoDB's protocol; MongoDB's own server
is not in the test suite. Port 27017. AnyGridDB connects to the host named
and to no other (no replica discovery).

```js
db.getSiblingDB("erp").createUser({
  user: "anygriddb",
  pwd: passwordPrompt(),
  roles: [{ role: "read", db: "erp" }],
});
```

An account with a role of administration is refused when the server says so.
A collection is a table, `_id` the row, a top-level field a column whose type
comes from the 200 newest documents; a nested value or a list shows as JSON.
Left out: names past 63 bytes or with control characters, fields past 300,
collections past 1,000. Two `_id`s that read alike (`1` and `"1"`, an ObjectId
and a text of its digits) stay two rows: the first in MongoDB's order of types
keeps the text, the other a digest of its type and text, the same at every
copy.

### OpenSearch

Tested on OpenSearch 2. Port 9200. **Indices** takes a pattern (`orders-*`);
empty, every open index but the hidden ones (`.`). The account reads only:
`all_access` and `security_manager` are refused when the server says so. Its
role needs, on the cluster, `cluster_composite_ops_ro` and
`cluster:monitor/main` (the check reads the cluster's version), and on the
indices `indices:data/read/*`, `indices:admin/mappings/get` and
`indices:admin/get`; a permission missing is refused
(`source_permission_missing`), and named. Redirects are not followed.

An index is a table, its mapping gives the types; an object or several values
show as JSON, an object's fields written with dotted keys (`"ship.city"`)
gathered into it as the index maps them. The same names, fields and
collections are left out as above.

## Sample databases

Chinook, Northwind, Sakila, Pagila and AdventureWorks on five engines over
TLS, to try AnyGridDB on: [`docker/lab/README.md`](../docker/lab/README.md).

```bash
./scripts/lab/up.sh --mssql
./scripts/lab/seed.sh --all
ANYGRIDDB_LAB_HOST=127.0.0.1 \
ANYGRIDDB_LAB_TLS_CA="$PWD/docker/lab/certs/ca.crt" \
  pnpm test:samples
```
