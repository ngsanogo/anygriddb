# 0241 — The language follows the account

- Status: Accepted
- Date: 2026-12-26
- Amends: [0219](0219-mail-in-its-readers-language.md)

## Context

[0219](0219-mail-in-its-readers-language.md) gave an account a language, the
one its app said last, for the mail written to it. The interface did not
read it: it took the choice kept in the browser, then the browser's own
languages, and told the server whichever it showed.

Someone who chose French, then signed in from a computer set to English,
read the app in English there, and their mail turned to English with it:
nothing they did had asked for it. On a shared computer, the choice of the
person before was told as the next one's.

## Decision

- **Signed in, the app is read in the account's language**, in every
  browser. A page takes it once it knows the session, and again when it was
  changed elsewhere.
- **The account's language changes when its person chooses one**, in the
  account's menu, and not otherwise. A choice the server did not keep is
  said.
- **An account that has none takes the language shown at its first visit**:
  the browser's when the app speaks it, else the instance's default. English
  shown while that default is not yet known is not told.
- **The browser keeps the last language read in it**, for what it shows
  before the session is known and once signed out: the sign-in page, a
  public link.

## Consequences

- One person has one language: read in French at work and in English on a
  phone is no longer possible, and was not for their mail.
- At the first visit after the update, a browser takes the language its
  account last had, which may be another browser's. Chosen again once, it
  stays.
- The sign-in page of a shared computer is in the language of whoever read
  the app there last, as before.
