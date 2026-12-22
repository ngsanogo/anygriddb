# 0222 — The product is named TableurDB, and an instance keeps what it stored

- Status: Accepted
- Date: 2026-12-22
- Amends: [0207](0207-one-signature-for-what-leaves.md) (the header that names
  an automation)
- Relates to: [0029](0029-https-only.md) (the instance's authority),
  [0106](0106-a-migration-asks-before-any-runs.md) (nothing is lost by an upgrade),
  [0160](0160-a-backup-holds-the-whole-database.md) (what a backup restores),
  [0200](0200-compatibility-and-deprecation-from-1-0.md) (the public
  interfaces)

## Context

The product was named AnyGridDB up to 0.31. It is named TableurDB from
0.32.0 on. The name was in what people see, in what operators type, in what
programs read, and in what an instance stores: its database, its volumes, its
certificates, the secrets it handed out.

## Decision

- **What someone sees, types or reads carries the new name**: the interface
  and its mail, the documentation, the image, the release's files, the
  Compose project, the operator command, the settings, the metrics, the
  database's roles, the cookies and the browser's storage, how a new token
  begins, a base's file.
- **What an instance stored is read as it is.** A file, a restore point, a
  token, a calendar's address, an automation's, a session or an authority
  made before keeps working, with nothing to do. A session's cookie and the
  browser's storage move to the new name by themselves.
- **An authority keeps the name it was made with.** A certificate says who
  issued it: what an existing authority signs names it as its own certificate
  does, or neither the application nor a workstation would follow one to the
  other. Its successor takes the new name, when its ten years end.
- **The stack keeps its project's name**, which its volumes bear.
  `scripts/from-anygriddb.sh` writes it in `.env`: copying volumes to rename
  them would ask for the room twice and a stop as long as the copy, and would
  give a way to lose them. Without that line, the new name would start an
  empty instance beside the data: the stack stops first, and says so.
- **The database's two roles are renamed where they stand**, at PostgreSQL's
  start, with every right they hold. On a PostgreSQL of the operator's own
  nothing is renamed: `database prepare` finds the one that is there.
- **A setting renamed is read under its former name in 0.32**, with a
  warning at each start, and the former command answers with one. Both go
  with 0.33.0. The names a script of ours alone sets have no such delay.
- **The former headers of outbound calls stay until 1.0.0**, as ADR 0207
  promised. An automation's call is named in `x-tableurdb-automation`; the two
  names before it leave with them.

What keeps the former name, inside, for good unless a reason of its own comes:

| What                                                                           | Why it stays                                                                                     |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Columns, functions, triggers, policies and tables in `ag_`                     | In every table and every stored function; the change trail names them; nobody is shown them      |
| Session settings in `anygrid.`                                                 | Read by the stored functions that write the change trail                                         |
| The channel `anygriddb_realtime`                                               | Named by the stored triggers                                                                     |
| The words `anygriddb:<use>` and `anygriddb-seal-<n>`                           | Part of how each secret's key and each row's seal are made: others would open and verify nothing |
| The names of advisory locks, and of a restore's temporary databases            | Two versions side by side must take the same lock, and find a restore that stopped               |
| The bytes that mark TableurDB's writes in SQL Server's Change Tracking         | What a client's database already recorded is still told from others' writes                      |
| Applied migrations, the changelog's past sections, the records before this one | History                                                                                          |

## Consequences

- An operator runs one script once, and changes what reads the metrics, the
  collector's `source`, and any schedule that names the folder or the command.
- A backup made before restores into this version: what opens the queue's
  tables to the application's role is no longer restored, but given again by
  `database prepare`, whatever that role's name was.
- An instance that skips 0.32 has no fallback for its settings: the script
  renames them, whichever version comes next.
