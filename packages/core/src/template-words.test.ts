import { describe, expect, it } from "vitest";
import { parseFormula } from "./formula";
import { LOCALES } from "./locales";
import { listTemplatesInputSchema, localizeTemplate } from "./template-words";
import { BASE_TEMPLATES, type BaseTemplate } from "./templates";

/** Every word a template writes, in the order it writes them. */
function wordsOf(template: BaseTemplate): string[] {
  const words: string[] = [];
  for (const table of template.tables) {
    words.push(table.name);
    for (const column of table.columns) {
      if (column.label) words.push(column.label);
      const config = column.config as
        { options?: Array<{ name: string }> } | undefined;
      for (const option of config?.options ?? []) words.push(option.name);
    }
    for (const row of table.rows ?? []) {
      for (const item of Object.values(row)) {
        for (const text of [item].flat()) {
          if (typeof text === "string") words.push(text);
        }
      }
    }
    for (const view of table.views ?? []) {
      words.push(view.name);
      const form = view.config?.form as { title?: string } | undefined;
      if (form?.title) words.push(form.title);
    }
  }
  for (const link of template.links ?? []) {
    words.push(link.label, link.inverseLabel);
  }
  for (const computed of template.computed ?? []) words.push(computed.label);
  return words;
}

/** Names, addresses, dates and codes stay in every language. */
const PROPER = [
  "Acme",
  "Boreal",
  "Lyon",
  "Nantes",
  "Sète",
  "Inès Martin",
  "Paul Durand",
  "Léa Bernard",
  "Hugo Petit",
  "Chloé Moreau",
];
/** Words a language keeps as English writes them. */
const SAME: Record<"fr" | "de" | "es" | "pt", Set<string>> = {
  fr: new Set([
    ...PROPER,
    "Contacts",
    "Email",
    "Pipeline",
    "Services",
    "Public",
    "Prospect",
    "Stock",
    "Tickets",
    "Description",
    "Sessions",
    "Format",
    "Standard",
  ]),
  de: new Set([
    ...PROPER,
    "Name",
    "Pipeline",
    "Status",
    "Format",
    "Team",
    "Tickets",
    "Ticket",
    "Workshop",
    "Integration",
    "Standard",
  ]),
  es: new Set(PROPER),
  pt: new Set(PROPER),
};
const kept = (word: string, locale: "fr" | "de" | "es" | "pt") =>
  SAME[locale].has(word) ||
  /^(https:\/\/|\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}\.\d{3}Z)?$)|@|^[A-Z]{3}-[A-Z0-9]{2}$/.test(
    word,
  );

describe("listTemplatesInputSchema", () => {
  it("takes a language the app writes", () => {
    expect(listTemplatesInputSchema.parse({ locale: "pt" })).toEqual({
      locale: "pt",
    });
  });

  it("refuses another language, none, or anything beside it", () => {
    for (const input of [{ locale: "it" }, {}, { locale: "fr", id: "crm" }]) {
      expect(listTemplatesInputSchema.safeParse(input).success).toBe(false);
    }
  });
});

describe("localizeTemplate", () => {
  it.each(
    BASE_TEMPLATES.flatMap((template) =>
      LOCALES.filter((locale) => locale !== "en").map(
        (locale) => [template.id, locale, template] as const,
      ),
    ),
  )("writes %s in %s, whole and consistent", (_, locale, template) => {
    const localized = localizeTemplate(template, locale);
    const before = wordsOf(template);
    const after = wordsOf(localized);
    expect(after).toHaveLength(before.length);
    before.forEach((word, index) => {
      const written = after[index] ?? "";
      if (!kept(word, locale)) expect(written, word).not.toBe(word);
      // The typographic apostrophe is required in French only.
      if (locale === "fr") expect(written).not.toMatch(/'/);
    });
    for (const table of localized.tables) {
      const refs = table.columns.map((column) => ({
        name: column.name ?? "",
        label: column.label ?? "",
      }));
      for (const column of table.columns) {
        if (column.formulaSource) {
          expect(() =>
            parseFormula(column.formulaSource ?? "", refs),
          ).not.toThrow();
        }
        const options = (
          column.config as { options?: Array<{ name: string }> } | undefined
        )?.options?.map((option) => option.name);
        if (!options || !column.name) continue;
        // A sample row's choice is one of its field's options.
        for (const row of table.rows ?? []) {
          const choice = row[column.name];
          if (typeof choice === "string") expect(options).toContain(choice);
        }
      }
    }
    // Names stay: views and rollups find what they name.
    expect(localized.links?.map((link) => link.inverseName)).toEqual(
      template.links?.map((link) => link.inverseName),
    );
    expect(
      localized.tables.flatMap((table) =>
        table.columns.map((column) => column.name),
      ),
    ).toEqual(
      template.tables.flatMap((table) =>
        table.columns.map((column) => column.name),
      ),
    );
  });

  it("leaves a template in English as it is", () => {
    const [first] = BASE_TEMPLATES;
    if (!first) throw new Error("no template");
    expect(localizeTemplate(first, "en")).toBe(first);
  });

  it("writes one English word as a label or as a value", () => {
    const crm = BASE_TEMPLATES.find((template) => template.id === "crm");
    if (!crm) throw new Error("no CRM");
    const companies = localizeTemplate(crm, "fr").tables[0];
    const sector = companies?.columns.find(
      (column) => column.name === "industry",
    );
    expect(sector?.label).toBe("Secteur");
    expect(
      (sector?.config as { options: Array<{ name: string }> }).options[0]?.name,
    ).toBe("Industrie");
  });
});
