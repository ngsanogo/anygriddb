import { LOCALES } from "@anygriddb/core";
import { i18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reasonOf } from "./errors";
import { activateLocale, browserLocale } from "./i18n";

const TRANSLATED = LOCALES.filter((locale) => locale !== "en");

/** The msgid and msgstr of every message of a PO catalog. */
function catalog(locale: string): Array<{ id: string; text: string }> {
  const po = readFileSync(`locales/${locale}/messages.po`, "utf8");
  return [...po.matchAll(/^msgid (".*")\nmsgstr (".*")$/gm)]
    .map((match) => ({
      id: JSON.parse(match[1] ?? '""') as string,
      text: JSON.parse(match[2] ?? '""') as string,
    }))
    .filter((entry) => entry.id !== "");
}

function placeholderNames(text: string): string[] {
  return [...text.matchAll(/\{(\w+)[,}]/g)]
    .map((match) => match[1])
    .filter((name): name is string => name !== undefined)
    .sort();
}

describe("i18n", () => {
  it("keeps an English identity catalog for the source locale", () => {
    const english = catalog("en");
    expect(english.length).toBeGreaterThan(900);
    expect(english.filter((entry) => entry.text === "")).toEqual([]);
  });

  it.each(TRANSLATED)("has a %s translation for every message", (locale) => {
    const translated = catalog(locale);
    expect(translated.length).toBeGreaterThan(900);
    expect(translated.filter((entry) => entry.text === "")).toEqual([]);
    for (const entry of translated) {
      expect(placeholderNames(entry.text), entry.id).toEqual(
        placeholderNames(entry.id),
      );
      if (!entry.id.includes(", plural,")) continue;
      expect(entry.text, entry.id).toMatch(/\bone \{.*\bother \{/);
    }
  });

  it("counts one thing in the singular", () => {
    // "1 rows deleted": a sentence that opens with a count is written
    // with plural(), which gives it its form for one.
    const bare = catalog("en").filter((entry) => /^\{count\} /.test(entry.id));
    expect(bare.map((entry) => entry.id)).toEqual([]);
  });

  it("keeps every placeholder in the English text", () => {
    for (const entry of catalog("en")) {
      expect(placeholderNames(entry.text), entry.id).toEqual(
        placeholderNames(entry.id),
      );
    }
  });

  describe("once a language is activated", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    /** What the app says in a language, its catalog read as the app reads it. */
    async function say(locale: (typeof LOCALES)[number]) {
      vi.stubGlobal("document", { documentElement: {} });
      await activateLocale(locale);
      expect(i18n.locale).toBe(locale);
      return (total: number) =>
        i18n
          ._(msg`${plural(total, { one: "# row", other: "# rows" })}`)
          .replace(/\s/gu, " ");
    }

    it.each(LOCALES)("reads the whole %s catalog", async (locale) => {
      // Every message is compiled here: one that cannot be is refused.
      const rows = await say(locale);
      expect(rows(1)).toMatch(/^1 \p{L}+$/u);
      expect(rows(1) === "1 row", "its own words").toBe(locale === "en");
      expect(rows(2)).not.toBe(rows(1).replace("1", "2"));
    });

    it("counts as the country whose language it is, not as another's", async () => {
      // Portugal says "0 linhas" and "1234 linhas". Brazil, which "pt"
      // alone names, says "0 linha" and "1.234 linhas".
      const portuguese = await say("pt");
      expect([0, 1, 1_234, 12_345].map(portuguese)).toEqual([
        "0 linhas",
        "1 linha",
        "1234 linhas",
        "12 345 linhas",
      ]);
      const french = await say("fr");
      expect([0, 1, 12_345].map(french)).toEqual([
        "0 ligne",
        "1 ligne",
        "12 345 lignes",
      ]);
      const english = await say("en");
      expect([0, 1, 12_345].map(english)).toEqual([
        "0 rows",
        "1 row",
        "12,345 rows",
      ]);
    });
  });

  it("takes the first browser language the app speaks", () => {
    expect(browserLocale(["fr-FR", "en-US"])).toBe("fr");
    expect(browserLocale(["de-DE", "fr-CA", "en"])).toBe("de");
    expect(browserLocale(["de-AT"])).toBe("de");
    expect(browserLocale(["es-MX", "en"])).toBe("es");
    expect(browserLocale(["pt-BR", "en"])).toBe("pt");
    expect(browserLocale(["pt", "en"])).toBe("pt");
    expect(browserLocale(["en-GB"])).toBe("en");
    // None spoken: the instance's default decides.
    expect(browserLocale(["it", "ja"])).toBeNull();
    expect(browserLocale(["xx"])).toBeNull();
    expect(browserLocale([])).toBeNull();
    // A tag that only begins like a language is not that language.
    expect(browserLocale(["fry", "enx"])).toBeNull();
  });

  it("reads the code of a failure wherever it comes from", () => {
    expect(
      reasonOf({ data: { reason: { code: "row_locked" } }, message: "x" }),
    ).toEqual({ code: "row_locked" });
    expect(
      reasonOf({
        error: "Unknown column: prix",
        code: "unknown_column",
        detail: "prix",
      }),
    ).toEqual({ code: "unknown_column", detail: "prix" });
    expect(reasonOf({ reason: { code: "too_many_rows" }, error: "x" })).toEqual(
      { code: "too_many_rows" },
    );
    // An unknown code, or no code at all, is a plain refusal.
    expect(reasonOf({ code: "made_up" })).toEqual({ code: "request_rejected" });
    expect(reasonOf(new Error("Unknown column: prix"))).toEqual({
      code: "request_rejected",
    });
  });
});
