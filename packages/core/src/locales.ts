/**
 * Interface languages kept complete in the repository (ADR 0041, ADR 0216).
 * English is the source. A language is offered only when its catalog,
 * its mail, and the names the server writes are complete.
 */
export const LOCALES = ["en", "fr", "de", "es", "pt"] as const;

export type Locale = (typeof LOCALES)[number];

const LOCALE_SET: ReadonlySet<string> = new Set(LOCALES);

export function isLocale(value: string): value is Locale {
  return LOCALE_SET.has(value);
}

/**
 * How each language names itself in a menu. These are endonyms, not
 * catalog messages: a person finds their language under its own name.
 */
export const LOCALE_ENDONYMS: Record<Locale, string> = {
  en: "English",
  fr: "Français",
  de: "Deutsch",
  es: "Español",
  pt: "Português",
};

/**
 * The tag dates and numbers are written in. English uses `en-GB`: the day
 * first and a clock of 24 hours, so one instant reads the same on every
 * screen. Portuguese is Portugal's.
 */
export const INTL_LOCALE: Record<Locale, string> = {
  en: "en-GB",
  fr: "fr-FR",
  de: "de-DE",
  es: "es-ES",
  pt: "pt-PT",
};

/** The tag for a language the app speaks; English otherwise. */
export function intlTag(language: string): string {
  return isLocale(language) ? INTL_LOCALE[language] : INTL_LOCALE.en;
}
