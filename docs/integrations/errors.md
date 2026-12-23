# Errors and traces

Both are off until an administrator turns one on, under Administration,
Connections, Notifications. Nothing new is required in the environment.
What the environment already sets still wins (ADR 0083).

## Errors

Paste a Sentry-compatible DSN, for example
`https://publickey@errors.example.com/12`. A store served under a path is
named by it: `https://publickey@example.com/errors/12`. There is no SDK
and no restart.

The store is told what the process writes in its log as an error: a page,
an API request or a background task that failed for a reason of the
instance's own. A request that was refused, or an import whose file is
wrong, is neither.

| What it is told             | Example                                                  |
| --------------------------- | -------------------------------------------------------- |
| Where                       | `rows.list`, `GET /api/v1/tables/:id`, `task purge`      |
| What: the kind and the code | `DatabaseError`, `42P01`, and the same of what caused it |
| The stack                   | The functions, files and lines                           |
| Which version               | `tableurdb@0.32.0`, and the commit                       |

It is never told the message of an error, which quotes the value that
failed, nor a row, a cookie, a header, an account, or an address. The line
in the log, at the same time, says which request it was
(Administration, Instance, Logs).

The same failure is sent once a minute at most, with how many times it was
met in between. If the store refuses a report, the card says why.

**Send a test** sends one message that says it is a test.

A failure in a browser is not sent: pages report it to the instance, which
keeps it in its log and counts it in `tableurdb_client_errors_total`.

## Traces

Set the collector's HTTPS address, for example
`https://collector.example.com`. Spans are posted to
`{endpoint}/v1/traces`. Headers, when the collector wants them, are
`k=v,k2=v2`. They are a secret.

| Span                             | What it times                                   |
| -------------------------------- | ----------------------------------------------- |
| `GET /api/v1/tables/:tableId`, … | A request, by its method and route              |
| `trpc rows.list`, …              | A call a page made, under its request           |
| `source read`, `source write`    | A transaction in a client's database, by engine |
| `job purge`, …                   | A background task                               |

A span is marked as an error when the instance failed, not when it refused.

Saving replaces the exporter that is running. The page says that traces
are being sent. If the process cannot replace the exporter, the page
says to restart before the new address is used.

`OTEL_EXPORTER_OTLP_ENDPOINT` and `OTEL_EXPORTER_OTLP_HEADERS`, when
set, are what the process uses. The page then shows that the
environment holds them, and a value saved here is not used.
