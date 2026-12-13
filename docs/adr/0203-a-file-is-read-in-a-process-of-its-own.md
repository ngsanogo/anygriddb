# 0203 — A file is read in a process of its own

- Status: Accepted
- Date: 2026-12-13
- Amends: [0025](0025-isolated-xlsx-parsing.md) (isolated XLSX parsing)
- Relates to: 0099 (an automation's scripts), 0183 (what an archive
  inflates to)

## Context

ADR 0025 reads an uploaded file in a worker thread with a heap of its own,
so that a hostile or broken file costs one failed import and not the API
process. The thread's heap ceiling does not promise that. Node ends the
thread when its heap fills little by little. When one allocation asks for
more than is left (an array that grows, a text made whole), V8 ends the
process, with every request, every open grid and every job in it.

A thread also has what its process has: the environment, with the
database's address and the instance's keys, the files of everyone, the
network.

An automation's scripts already run apart from all that (ADR 0099): in a
process started with Node's permission model and an empty environment.

## Decision

- **Each file is read in a process of its own**, started for it and ended
  with it. Its heap is the one the thread had (`import.parse_heap_mb`), and
  so are its times, its places (ADR 0183) and the batches it hands over one
  at a time (ADR 0064). A process that ends before its answer fails that
  file, as `invalid_import`.
- **It is confined as a script's is**, by the same code: it reads its own
  code, the file it was given and a folder made for it, writes in that
  folder only, opens no connection, starts nothing, and is given no
  environment.
- **It goes with the API process**: when that one is gone, it ends.

## Rejected

- **A smaller heap for the thread, or lower ceilings for the file.** Either
  makes the end of the process rarer, and refuses honest workbooks.
- **A pool of processes kept ready.** A process starts in some 15 ms more than
  a thread did. One kept for the next file would keep what the last one left.

## Consequences

- A file that takes all its memory costs one failed import, however it takes
  it. The same holds for a fault of the parser.
- The reader of a workbook parks a sheet on the disk when its strings come
  after it. The library that made that file walked its whole path, which a
  confined process may not: AnyGridDB's patch names the file itself.
- From sources, as in development, the reader is compiled when it starts,
  which takes a process and a cache: there its heap is held, and it is not
  confined.
