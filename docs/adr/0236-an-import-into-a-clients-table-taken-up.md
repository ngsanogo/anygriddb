# 0236 — An import into a client's table taken up where it stopped

- Status: Accepted
- Date: 2026-12-25
- Amends: [0149](0149-an-import-taken-up-where-it-stopped.md), whose point 5
  left out an import that only adds rows to a client's table
- Relates to: 0028 (the trail of a client's writes), 0064 (imports written as
  the file is read), 0168 (a run holds what it makes)

## Context

An import that stops, on a restart of the instance or a failure, is tried
again from the tasks menu and goes on after the lines it kept (0149). It
knows them because each batch notes its last line in the transaction that
writes its rows. A client's table is written in the client's database: no
note of TableurDB's is in that transaction, so such an import was not tried
again, and its author was left to find which lines of the file were in.

The trail of a client's writes (0028) already says, for each row, that it was
asked for, then that it was applied or abandoned. What it cannot say is what
became of a transaction that stopped as it committed.

## Decision

1. **Each transaction of the client's database is noted twice.** Once its
   rows are written and before it commits, the import's task takes the lines
   it will have done and the writes of the trail for those rows. Once it has
   committed and the trail says applied, the task takes the lines as done.
   The first note is written while the client's transaction is open: refused
   to a run that has lost the task (0168), it takes the rows back with it.
2. **Tried again, it goes on after the lines noted as done.** A transaction
   noted as about to commit and not as done is settled by its trail: applied,
   its lines are done; abandoned, they are written again.
3. **When the trail says neither**, the instance stopped as the client's
   database committed, and nothing here tells whether it did. The import is
   not tried again: it is refused with the lines of the file in question
   (`import_lines_unsure`), for its author to look for in the table before
   importing the rest. This is the one case left of what 0149 left to the
   author, and it now names the lines.
4. **Its report counts each line once**, as in TableurDB's own table: a part
   refused for one row and written again row by row notes each row's line.
5. **One by key is unchanged**: it is taken up from its start, each line
   finding the row an earlier attempt wrote.

## Rejected

- **Noting the lines only after the commit.** An instance that stops between
  the commit and the note writes those rows twice when tried again.
- **Noting them only before.** One that stops between the note and the commit
  loses them, with a report that counts them.
- **A table of TableurDB's in the client's database**, written in its
  transaction. The instance writes nothing there that the client did not ask
  for, and the account it is given often cannot make a table.
- **Finding the rows again by their values.** A file may hold the same line
  twice, and the table rows alike from elsewhere.
- **Letting the author choose** between writing the lines in question again
  and leaving them out, from the tasks menu. A choice made without looking in
  the table is a guess; once they have looked, the lines that are missing are
  theirs to import.

## Consequences

- A restart, a failure or a cancel in the middle of a long import into a
  client's table no longer leaves its author to sort the file by hand.
- Each transaction of such an import, a hundred rows at most, writes two more
  notes to its task.
- No migration: the notes are in the task's checkpoint.
