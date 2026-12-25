# 0237 — A change proposed to a row

- Status: Accepted; amended by [0238](0238-a-tables-proposals-that-wait.md)
- Date: 2026-12-25
- Relates to: 0103 (a write compared with what was seen), 0123 (person
  events), 0144 and 0145 (fields shown on some rows), 0046 (a client's table)

## Context

Whoever may read a row and not write it had one way to say that a value is
wrong: a comment. Whoever may write it then read the comment, opened the
field and typed the value again, and nothing tied the change to what asked
for it. Where the people who know a value and the people who answer for it
are not the same (a ward's list kept by its head, a catalogue kept by one
team and read by many), that is the daily case.

## Decision

Whoever may comment on a row may **propose a change** to it: values for some
of its fields, with a word saying why. Nothing is written in the row.
Whoever may write the row **accepts** it, and the values are written then, or
**declines** it with a word; its author may take it back.

- **Who proposes** holds `rows.comment` on the table and reads the row. No
  permission is added: saying what a row should hold is a comment with
  values. They propose for the fields they are shown on that row (0144,
  0145), whether or not they may write them.
- **What can be proposed** is what a form can ask: not a computed field, a
  link or a file. A value is held to the field's own rules when it is
  proposed (`proposal_field`, and the refusals of any write); one the row
  already holds is dropped, and a proposal of nothing new is refused
  (`proposal_empty`).
- **Who answers** holds `rows.write` on the row. Accepting writes the values
  **as the accepter's own change**, with the source `proposal`, through the
  one path every row write takes: field rules, a rule of the rows, a locked
  row, a reason asked, the trail. What the accepter's role refuses to write
  is refused then as well.
- **Over what was seen** (0103). The accepter sends what their page shows of
  each field; a value that moved since is refused (`row_conflict`,
  `source_conflict` on a client's table) and the proposal still waits. What
  the proposer saw is not kept: the person who answers for the row decides
  on what it holds now.
- **Each reader sees the fields they are shown.** A proposal that also
  names a field its reader is not shown says so and names none of them; one
  that names only such fields is not listed. Whoever does not read every
  field of a proposal cannot accept it (`access_denied`): someone who does
  answers it.
- **Told** (one person event, `proposal`, in the bell, by mail and in the
  digest as each person chose): those who may write rows of the table when
  one is made (above `proposal.people_told`, those who manage the base),
  its author when it is accepted or declined.
- **Ceilings:** `row.proposals_open` waiting on a row
  (`too_many_proposals`), `proposals.listed` shown for a row.
- **A client's table** takes proposals when its rows may be updated; the
  proposal is marked once the client's database took the write. Elsewhere it
  is marked in the write's own transaction.
- **The first answer stands** (`proposal_decided`): a proposal is answered
  once, and is kept afterwards with its answer, beside the row's comments.

A field deleted for good leaves every proposal; one left with nothing goes.
An option renamed is renamed in the proposals that wait, as in the rows and
in the templates of new rows (`renameKeptOptions`): one already answered
keeps what was proposed then. An erased account's proposals stay under the
erased author, as its comments do; an account's export lists where and when
it proposed or answered, never the values. Proposals do not travel in a copy
of a table nor in a base's file, where a row's comments do: a proposal waits
for an answer from the people of the table it was made on.

## Rejected

- **A permission of its own.** One more line in every role for what no role
  that comments should lack; a made role that comments proposes too.
- **A copy of the row to edit, merged later.** It asks for a second write
  path with its own rules, and a row's rules are what a proposal must not
  get round.
- **Accepting part of a proposal.** The accepter can decline and write the
  fields they keep; a proposal half applied says nothing clear to its author.
- **Keeping what the proposer saw and refusing when it moved.** A proposal
  may wait for days; the answer is given by someone who reads the row as it
  is.
- **Links and files.** A link is a choice among rows its reader may not
  read, a file is kept a day when no row holds it (0062): each wants its own
  answer.

## Consequences

- One migration: `row_proposals`, and `proposal` among the kinds of notice.
- A change accepted reads in the row's history as the accepter's, "a
  proposed change, accepted"; who proposed it is on the proposal.
- Whoever may write rows of a table under a rule of rows is told of a
  proposal on a row they may not read, as someone named in a comment is: the
  notice names the table and the row, never a value.
- A column of a client's table that takes no write is refused when the
  proposal is accepted, not when it is made.
- Proposals are answered from a row's panel. Nothing lists a table's
  proposals that wait: not now.
