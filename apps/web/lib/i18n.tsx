/**
 * The person's language (ADR 0041). Messages are Lingui catalogs, one per
 * language; English is the source. The account's language wins once the
 * session is known (ADR 0241); until then, and signed out, the one last
 * read here, then the browser's when the app speaks it, then the
 * instance's default.
 */
import { intlTag, isLocale, type Locale } from "@tableurdb/core";
import { i18n } from "@lingui/core";
import { formatClock, formatDay, formatInstant } from "./format";
import { I18nProvider as LinguiProvider } from "@lingui/react";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type { Locale };

const STORAGE_KEY = "tableurdb_locale";

const LocaleContext = createContext<{
  locale: Locale;
  /**
   * Whether the language shown was asked for: picked, the account's, the
   * browser's, or the instance's default once it is known. English drawn
   * while waiting for that default is nobody's.
   */
  settled: boolean;
  /** Shows a language, and keeps it for this browser's next page. */
  setLocale: (locale: Locale) => void;
  /**
   * The instance's language, used until the person picks one, when their
   * browser asks for none the app speaks.
   */
  adoptDefault: (locale: Locale) => void;
}>({
  locale: "en",
  settled: false,
  setLocale: () => undefined,
  adoptDefault: () => undefined,
});

/** The language last shown here to someone who picked it, if any. */
function storedLocale(): Locale | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored !== null && isLocale(stored) ? stored : null;
  } catch {
    return null;
  }
}

/** The first of the browser's languages the app speaks, if any. */
export function browserLocale(languages: readonly string[]): Locale | null {
  for (const language of languages) {
    const primary = language.toLowerCase().split("-")[0] ?? "";
    if (isLocale(primary)) return primary;
  }
  return null;
}

function navigatorLocale(): Locale | null {
  return browserLocale(
    navigator.languages.length > 0 ? navigator.languages : [navigator.language],
  );
}

/** The picked language, or the browser's, or English. */
export function initialLocale(): Locale {
  return storedLocale() ?? navigatorLocale() ?? "en";
}

/** Loads a language's catalog and switches every message to it. */
export async function activateLocale(locale: Locale): Promise<void> {
  if (i18n.locale === locale) return;
  const { messages } = (await import(`../locales/${locale}/messages.po`)) as {
    messages: Record<string, string>;
  };
  // Plurals and the numbers in a message follow the tag, as every other
  // number does: "pt" alone is Brazil's, where zero is singular.
  i18n.loadAndActivate({ locale, locales: intlTag(locale), messages });
  document.documentElement.lang = locale;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() =>
    isLocale(i18n.locale) ? i18n.locale : "en",
  );
  // The instance's default applies only when neither the person nor their
  // browser named a language the app speaks.
  const [settled, setSettled] = useState(
    () => storedLocale() !== null || navigatorLocale() !== null,
  );
  const chosen = useRef(settled);
  const wanted = useRef(locale);
  const change = useCallback(async (next: Locale) => {
    wanted.current = next;
    await activateLocale(next);
    // Another was asked for while this one's catalog came.
    const last = wanted.current;
    if (last !== next) await activateLocale(last);
    setLocaleState(last);
    setSettled(true);
  }, []);
  const adoptDefault = useCallback(
    (next: Locale) => {
      if (!chosen.current) void change(next);
    },
    [change],
  );
  const setLocale = useCallback(
    (next: Locale) => {
      chosen.current = true;
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // The choice still applies to this page.
      }
      void change(next);
    },
    [change],
  );
  return (
    <LocaleContext value={{ locale, settled, setLocale, adoptDefault }}>
      <LinguiProvider i18n={i18n}>{children}</LinguiProvider>
    </LocaleContext>
  );
}

export function useLocale() {
  return useContext(LocaleContext);
}

type Instant = string | number | Date | null | undefined;

/**
 * Instants as every screen writes them, in the reader's language: a day
 * and its time, a day, or a time to the minute. One that is missing is a
 * dash.
 */
export function useWhen(): {
  instant: (value: Instant) => string;
  day: (value: Instant) => string;
  clock: (value: Instant) => string;
} {
  const { locale } = useLocale();
  const written =
    (format: (value: string | number | Date, language: string) => string) =>
    (value: Instant) =>
      value === null || value === undefined || value === ""
        ? "—"
        : format(value, locale);
  return {
    instant: written(formatInstant),
    day: written(formatDay),
    clock: written(formatClock),
  };
}
