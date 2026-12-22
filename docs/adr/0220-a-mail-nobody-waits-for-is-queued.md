# 0220 — A mail nobody waits for leaves through the queue

- Status: Accepted
- Date: 2026-12-22
- Amends: [0125](0125-one-outbound-service.md) (where mail goes when it
  leaves its request), [0123](0123-person-notification-preferences.md) (how
  a mail sent at once is sent)

## Context

A mail to a person was sent by whatever caused it, while it ran: a comment
that mentions three people opened three sessions with the relay before it
answered, and giving a role, opening a base as an administrator or acting
as someone waited the same way. A relay that answers nothing holds each
session ten seconds.

A mail the relay did not take was logged and lost. That included the mails
about an account's safety, which a person cannot turn off (ADR 0043): a
changed password, second factors removed, a lock. A relay restarted in that
minute, or one that answers "not now" to a sender it does not know yet, left
the person untold, and nothing counted it.

[0125](0125-one-outbound-service.md) left mail on its own path "for the
moment", to join the delivery journal later. The journal's rows belong to a
webhook or a channel, and whoever manages those reads what was sent and
asks for a new try. A person's mail belongs to that person: its text is not
for a screen of Administration, and nobody is there to try it again by hand.

## Decision

- **A mail nobody waits for at a screen is a task of the queue**
  (`person_mail`, `notify/person-mail.ts`): a person's notice sent at once
  (ADR 0123), a word about the account's safety, an administrator's alert,
  and each account's copy of an administrator's notice (ADR 0052), whose
  own task now writes one mail per account instead of sending them. It is
  written in its reader's language when queued (ADR 0219), and holds the
  account's id, never its address: the address is read when the mail is
  sent.
- **What a person waits for stays in its request**, which says how it
  went: a code, a link to sign up or to choose a password, an invitation, a
  test of the relay. None of these waits in the queue, where a link would
  be a password to be (as the first link of an account already is made
  only when it is sent).
- **A relay that does not take a mail is tried again**, ten times in some
  three and a half hours, each wait longer than the last. A relay that
  refuses the mail itself for good (its recipient or its content, a 5xx
  answer) is not asked again. Every try carries the same Message-ID, so a
  reader the relay served twice shows the mail once.
- **Nothing goes** to an account deleted since, to one disabled since
  unless the mail is about the account itself or is an administrator's
  notice, or once mail is no longer set up.
- **A mail given up is counted and logged, and its text is not kept**:
  `anygriddb_mail_failed_total` by what became of the try (`retried`,
  `refused`, `gave_up`), and a log line without the address.
- **It runs in the instance's own lane, after that lane's other work**: a
  relay that answers nothing holds a worker ten seconds a mail, and must
  not keep the alerts and the purges waiting.
- The digest keeps its own way: what it could not send stays for its next
  run. An automation's mail is a step of its run, said in its log; a
  webhook that mails is a delivery of the journal.

## Consequences

- Posting a comment, giving a role or locking an account no longer waits
  for the relay, and no longer depends on it.
- A mail may arrive some hours late, and after what it tells of has
  changed again; it says what happened, and its link shows what is.
- A mail whose answer was lost after the relay took it is sent twice;
  the Message-ID lets the reader show one.
- An operator's signal that mail does not leave is the counter and the
  log, not a screen.

## Rejected

- **The delivery journal for a person's mail.** Its rows are read and
  tried again by whoever manages a webhook or a channel; a person's mail
  has no such reader, and its text is not Administration's to show.
- **Sending without waiting, in the request's process.** The wait goes,
  the loss stays, and a mail in flight is lost with the process.
- **Queueing the links and the codes too.** A secret would wait in a
  table, and the person at the screen would not learn that it did not go.
