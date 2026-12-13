# 0025 — XLSX files are parsed in an isolated worker

- Status: Accepted; amended by 0183, 0203
- Date: 2026-11-07
- Amends: the exceljs row of [0020](0020-kept-as-is.md)

## Context

Imports parse files uploaded by users, so the input is untrusted. exceljs,
the XLSX library (ADR 0020), has had no upstream release since 2023.
Several forks exist.

An XLSX file is a zip archive of XML parts. A small upload can expand to
gigabytes (a zip bomb) or hold XML that takes a long time to parse.

## Decision

- **Parsing runs in a `worker_thread`**, started by the import job, with:
  - `resourceLimits` on its heap;
  - a time limit, after which the job terminates the worker and fails;
  - a cap on each zip entry's uncompressed size and on the total, checked
    from the archive's directory before anything is inflated. (Amended:
    also counted as each entry inflates, and a process reads a few files
    at once, ADR 0183.)
- **exceljs stays**, behind the existing import and export interface.
- **Before phase 1 moves imports onto graphile-worker**, maintained forks
  and alternatives are evaluated:
  - license (OSI only);
  - a streaming reader;
  - known vulnerabilities;
  - who maintains it.
- **A switch** only changes the code behind the interface.
- SheetJS stays excluded (ADR 0020 rule files).

## Consequences

- A hostile or broken file costs one failed job, not the API process.
- Exports keep using exceljs in the job. Writing is lower risk than parsing
  untrusted input.

## Rejected

- **Parsing in the request.** It blocks the event loop and has no limits.
- **Switching library now without evaluation.** No candidate has proven
  better maintenance yet.

## Evaluation (2026-11-07)

Done before imports moved onto graphile-worker, as decided above.

| Candidate                | Finding                                                                                                                            |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| exceljs 4.4.0            | MIT, streaming reader. No release since 2023                                                                                       |
| `@protobi/exceljs`       | A fork of exceljs                                                                                                                  |
| `@ayocore/exceljs` 5.0.4 | A Node-only fork of exceljs                                                                                                        |
| `read-excel-file` 9.3.14 | MIT, but it reads the whole file at once, and brings zip and worker dependencies of its own to follow (`unzipper-esm`, `worker-f`) |
| `excelts`                | Not published on npm                                                                                                               |

**Outcome:** exceljs stays, now parsed in the isolated worker. No candidate
gave a reason to switch that outweighed a new dependency chain to follow.
The question comes back when upstream releases again or a candidate's
standing changes.
