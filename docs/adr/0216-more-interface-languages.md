# 0216 — More interface languages, each kept complete

- Status: Accepted (amends 0041); amended by 0225
- Date: 2026-12-19
- Amends: [0041](0041-english-source-locale.md)

## Context

English is the Lingui source, and French is a complete catalog (ADR 0041).
A language that shows English wherever it lags is not a language the
product offers: a person cannot tell what was translated. The instance's
default language is one of the languages the interface speaks, and system
mail follows that language.

## Decision

- **German (`de`), Spanish (`es`), and Portuguese of Portugal (`pt`) join
  French in the repository**, one after the other. A catalog ships only
  when it is complete: no empty `msgstr`, and the placeholders match the
  `msgid`. Portuguese of Brazil is read as `pt`.
- **English stays the source language.** Authors still write the macros in
  English. The check that guards French typography stays French-only.
- **A language is complete or it is not offered.** The language menu, the
  instance default, the browser's language, system mail, and the names the
  server writes all use the same list.
- **What a person types is read in those languages too**: a month's name, a
  yes or a no, the roles of a file of people. A word that means two things
  in two of them is left out.
- **Mail signatures for German, Spanish, and Portuguese use the English
  signature columns already stored.** No new columns. The mail's subject
  and body are written in the reader's language.
- **A person who already picked a language keeps it.** An instance whose
  default was English or French keeps that default.

## Rejected

- **Shipping a language that falls back to English sentence by sentence.**
  The gaps are invisible, and the catalog is never finished.
- **New signature columns per language.** The English signature is what an
  operator has already written for every language that is not French.

## Consequences

- CI fails when a language offered is missing a message, has an empty
  translation, or has lost a placeholder.
- An instance's default language can be any of those offered. People who
  already chose a language are left on it.
