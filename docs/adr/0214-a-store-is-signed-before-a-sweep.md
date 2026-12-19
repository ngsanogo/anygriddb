# 0214 — A store is signed before anything is deleted from it

- Status: Accepted
- Date: 2026-12-19
- Amends: 0010 (the job that removes files no row names)

## Context

Every night a job deletes the stored files that no row names. Only the
database that owns the store can say which those are. Nothing checked that
it did: the operations guide asked for one store per instance, and a copy
of an instance started with the same `S3_*` settings, to try an upgrade,
deleted every file sent to the instance since the copy was made. So did a
database brought back to an earlier moment beside a store that was not, and
an empty one started in front of a full bucket. The files were gone for
good, and nothing had said a word.

A copy cannot be told from its original by what its database holds: that is
the same. It shows only in the store, once both have used it.

## Decision

- **A database signs the store each night**, under `marks/`, with a mark it
  makes anew each time, and takes its last one away. It keeps the name of
  its mark (`instance_settings`, `fileStoreMark`).
- **A mark it did not make is another database's**, or its own from a life
  it was brought back from. One more than two days old is of a database that
  stopped, and is taken away.
- **Nothing is deleted until a database has been alone on the store for
  seven days**: the days someone has to see that the wrong database was
  brought back, or that a copy uses the bucket. While two use it, neither
  deletes. When one goes, the other deletes again by itself.
- **The new mark is written before the old one goes**, each under its own
  name. Two databases that sign at the same instant leave two marks, where
  one file written by both would keep the last and hide the other.
- **A file younger than the database's last mark is left.** A copy made
  since that mark was signed finds no other, and may lack the file's row.
- **Health says it** while another database uses the store, and the log each
  night. `anygriddb storage sweep` waits the same days and says until when;
  `--force` is the operator's word that the store is the instance's own.

## Consequences

- The first files are deleted seven days after the upgrade that brings this,
  after a move to another store, and after a restore of the database without
  its files. They take room meanwhile, and nothing else.
- An instance on an earlier version does not sign: a copy that runs this one
  does not see it.
- What someone deletes for good on a copy, or what its own dates purge, is
  deleted from the store they share. A copy takes a bucket of its own.

## Rejected

- **An identity in the store, checked against the database's.** A copy of
  the database has it too.
- **The instance's address in the mark.** A copy is often run under the same
  one, and an instance that changes its address is no other.
- **One mark that each rewrites.** Two jobs that start at the same second
  each read it before the other writes: one of them never learns.
- **Asking an administrator before deleting again.** Most would be asked
  about a copy that went long ago.
