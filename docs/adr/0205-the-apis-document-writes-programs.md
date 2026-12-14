# 0205 — The API's document is written for the programs made from it

- Status: Accepted
- Date: 2026-12-14
- Relates to: 0040 (the MCP server, which gives the same document), 0086 (the
  administration API), 0200 (what stays compatible from 1.0)

## Context

Each base has an OpenAPI document, and generators write a program's client
from such documents. The document was valid. The clients written from it, in
Python, TypeScript and Go, did not work:

- Python could read no record that held a date and time: the pattern of its
  zone was one to look for anywhere in the text, and that client looks for it
  at the start.
- One schema served reads and writes. A list's options were closed for both:
  an option added on screen made the whole table unreadable to a program
  written the day before. Nothing said that null empties a field, and no
  typed client could send it.
- What a write answers was not described: the id of a new record was lost.
- No operation had a name, and tables were named by their id:
  `tables01a2737101277dce95d47129f3fa5f2aRecordsPost`.
- The administration API asked a name to match a pattern of Unicode classes,
  which Python cannot read: it could make no account.

## Decision

- **What a read gives and what a write takes are two schemas**,
  `OrdersFields` and `OrdersInput`. A read is held to a type and nothing
  more: no closed list of options, states or error codes, no length, no
  mask. A write is held to all the server holds it to, says that null
  empties a field, and leaves out what its caller cannot write.
- **Every part has a name**, made from the table's: `listOrdersRecords`,
  `OrdersRecord`. Accents go, words run together. Two tables whose names come
  to the same one both take the end of their id, so that removing one never
  gives its name to the other. Renaming a table renames it in the document
  and in the next client written from it; the addresses, which hold ids, do
  not change.
- **Every answer is described**, refusals included, and what is always there
  is said to be.
- **A document says only what any language can read:** a pattern starts at
  the start of its text and names no class of Unicode.
- **A client's table offers the writes its administrator opened**, its
  records and links named by their key. A link is written where its key is
  held: from the other side, it would change rows of another table in a
  transaction of its own, and a batch could then be half done.

## Rejected

- **Generating clients ourselves.** Each language has its generators, which
  their users know. A document they read well serves all of them.
- **Keeping the lists of options closed for reads.** A program would know the
  options by type, and fail on the first one added.
- **Names from ids alone.** They never collide and nobody can read them.

## Consequences

- A client written from the former document is to be written again to gain
  this; the requests and the answers themselves have not changed, and one
  already in use goes on as it did.
- Two tables named `Items` and `New items` still meet in a Go client, whose
  generator names a constructor `NewItems`. That is for the program to
  settle, with the generator's own renaming.
