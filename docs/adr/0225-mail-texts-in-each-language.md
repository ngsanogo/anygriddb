# 0225 — Mail signatures and invitation notes in each language

- Status: Accepted
- Date: 2026-12-23
- Amends: [0072](0072-instance-identity.md), [0216](0216-more-interface-languages.md)

## Context

ADR 0072 stores a signature and an invitation note in each language mail
is written in. When only English and French were offered, that meant two
pairs of settings. ADR 0216 added German, Spanish, and Portuguese, and
kept those two pairs: a mail in any language other than French took the
English texts. The subject and the body of that mail are written in the
reader's language. The operator's own words were not.

## Decision

- **Each language the instance speaks has its signature and its
  invitation note.** The keys already kept for English and French stay.
  German, Spanish, and Portuguese take keys of the same form
  (`mailSignatureDe`, `mailInvitationDe`, and so on). A missing key is
  empty, as a missing English or French key already was.
- **A mail takes the texts of its language.** An empty text adds nothing.
  English is no longer copied into a German, Spanish, or Portuguese mail.
- **English and French keep what an administrator already wrote.** After
  an upgrade, a mail in German, Spanish, or Portuguese carries no
  signature and no invitation note until those languages are written.

## Consequences

- Administration's Identity page offers the five languages. The sign-in
  trail names each new setting.
- An instance that wrote only English and French keeps those mails as
  they were. The other languages start empty.

## Rejected

- **Keeping the English texts for every language that is not French.**
  The reader then gets a mail whose body is in their language and whose
  close is in English.
- **Falling back to English when a language's own text is empty.** The
  Identity page would show an empty field while the mail still carried
  English, and an administrator could not leave that language unsigned
  while English had a signature.
