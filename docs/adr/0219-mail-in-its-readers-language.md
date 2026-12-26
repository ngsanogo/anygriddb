# 0219 — Mail in the language its reader reads the app in

- Status: Accepted; amended by 0241
- Date: 2026-12-21
- Amends: [0041](0041-english-source-locale.md)

## Context

[0041](0041-english-source-locale.md) wrote the product's mail in the
instance's default language, "user preference when a column exists later";
[0072](0072-instance-identity.md) and
[0216](0216-more-interface-languages.md) speak of the reader's language. The
app chose its language in the browser alone (a choice kept there, or the
browser's own languages), and the server never learnt it: someone reading the
app in French on an instance whose default is English got every notice,
digest, alert and security mail in English. Only the sign-up's mail followed
its page.

## Decision

- **An account keeps the language its person reads the app in**
  (`users.locale`, migration 0199): none until the app says it.
- **The app says it** once it knows the session, and again when the person
  changes language (`auth.setLanguage`); a sign-up takes the language of the
  page that makes the account. An administrator acting as someone keeps
  their own. It is a preference: the sign-in trail does not record it.
- **What is mailed to an account is written in its language**, and in the
  instance's default for one that has none. A person's notice carries its
  mail as words to write in a voice (`PersonNotice.mail`): the delivery
  writes it for each reader, the digest's subject included. A mail sent
  outside the delivery reads its reader's voice (`readAccountVoice`,
  `readAccountVoices`).
- **What goes to an address rather than to an account keeps the instance's
  default**: an invitation (the address may have no account, and nothing may
  tell whether it has), a channel of the instance, a webhook that mails. An
  administrator's notice keeps the words its author wrote; what the product
  writes around them follows each reader.
- The language is part of the account's data export.

## Consequences

- An account's mail follows its language from its person's next visit to the
  app; until then it is in the instance's default, as before.
- The interface does not take the account's language: a new browser starts
  from its own languages, and says its language once the session is known.
  An account has one language, the one its app said last.
- A language added to the app needs nothing here: the column takes any two
  letters, and the server reads only those it writes mail in.
