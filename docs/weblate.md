# Weblate and additional locales

## Current catalogs

| Path                              | Role                                         |
| --------------------------------- | -------------------------------------------- |
| `apps/web/locales/en/messages.po` | Source locale (identity: `msgstr` ≈ `msgid`) |
| `apps/web/locales/fr/messages.po` | French translations                          |
| `apps/web/locales/de/messages.po` | German translations                          |
| `apps/web/locales/es/messages.po` | Spanish translations                         |
| `apps/web/locales/pt/messages.po` | Portuguese (Portugal) translations           |

The languages are listed once, in `packages/core/src/locales.ts`; the Lingui
config (`apps/web/lingui.config.ts`) reads that list. Each catalog is kept
complete (ADR 0216). Their shared terms: [`i18n-glossary.md`](i18n-glossary.md).

## Weblate component (operator)

When hosting Weblate against this repository:

- **File mask:** `apps/web/locales/*/messages.po`
- **Source language:** English (`en`)
- **File format:** gettext PO
- **Base file:** `apps/web/locales/en/messages.po`
- **New language:** adds `apps/web/locales/<code>/messages.po`

Prefer Weblate pull requests over direct pushes to `main`. Do not edit the same
PO in git and Weblate in the same week without a lock.

After a Weblate PR lands, CI must pass `i18n:verify` and `apps/web` unit tests
(no language may lack a translation).

## Adding a language

A language is offered once it is complete, never before:

1. Add its code, its own name, and its date tag to
   `packages/core/src/locales.ts`. The tag names a country: plurals and
   numbers follow it, in the messages as in the cells.
2. Run `pnpm typecheck`. It names every place that lacks the language: mail
   (`apps/api/src/mail-i18n.ts`), the names the server writes
   (`made-names.ts`), the templates (`template-words.ts`), what the page says
   before its catalog loads (`apps/web/lib/load-failure.ts`), and the words
   people type in it: the months (`typed-text.ts`), yes and no
   (`cell-values.ts`), the roles and the columns of a file of people
   (`people-file.ts`).
3. Run `pnpm test`. It names what runs before the app and has no types:
   `apps/web/index.html` and `apps/web/public/theme.js`.
4. Run `pnpm --filter @anygriddb/web i18n:extract`, then translate
   `apps/web/locales/<code>/messages.po`, after adding its terms to the
   glossary. `i18n:verify` reads every catalog there is.

## Related

- ADR [0041](adr/0041-english-source-locale.md),
  [0216](adr/0216-more-interface-languages.md)
- [`i18n-glossary.md`](i18n-glossary.md)
