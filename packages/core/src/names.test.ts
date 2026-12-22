import { describe, expect, it } from "vitest";
import {
  columnLabelSchema,
  deriveColumnName,
  labelSchema,
  tidyLabel,
} from "./names";

describe("deriveColumnName", () => {
  it("slugs labels and avoids clashes and reserved names", () => {
    expect(deriveColumnName("Prix TTC (€)", new Set())).toBe("prix_ttc");
    expect(deriveColumnName("Prix TTC", new Set(["prix_ttc"]))).toBe(
      "prix_ttc_2",
    );
    expect(deriveColumnName("2024", new Set())).toBe("f_2024");
    expect(deriveColumnName("id", new Set())).toBe("f_id");
    expect(deriveColumnName("tableurdb_seq", new Set())).toBe(
      "f_tableurdb_seq",
    );
    expect(deriveColumnName("🙂", new Set())).toBe("field");
  });

  it("refuses labels with braces or control characters", () => {
    expect(columnLabelSchema.safeParse("Nom / Prénom").success).toBe(true);
    expect(columnLabelSchema.safeParse("{x}").success).toBe(false);
    expect(columnLabelSchema.safeParse("a\u0007b").success).toBe(false);
  });
});

describe("labelSchema", () => {
  const takes = (name: string) => labelSchema.safeParse(name).success;

  it("takes a name as people write one, its signs with it", () => {
    for (const name of [
      "Orders",
      "Dépenses > 100 €",
      "Revenus, par mois",
      "Taux de marge %",
      "Entrées — sorties",
      "€ payés",
      "(archive) 2024",
      "José O’Neil",
      "📊 Ventes",
      "案件",
    ]) {
      expect(takes(name), name).toBe(true);
    }
    // Spaces around a name are not part of it.
    expect(labelSchema.parse("  Orders  ")).toBe("Orders");
  });

  it("refuses a name with nothing to read, of more than a line, or too long", () => {
    for (const name of [
      "",
      "   ",
      "—",
      "***",
      "€ %",
      "a\nb",
      "a\tb",
      "a\u2028b",
    ]) {
      expect(takes(name), JSON.stringify(name)).toBe(false);
    }
    expect(takes("a".repeat(80))).toBe(true);
    expect(takes("a".repeat(81))).toBe(false);
  });

  it("refuses the marks that turn a text around", () => {
    // Read from the right, "Annual\u202Efdp.exe" shows as "Annualexe.pdf".
    expect(takes("Annual\u202Efdp.exe")).toBe(false);
    expect(takes("a\u2066b")).toBe(false);
  });
});

describe("tidyLabel", () => {
  it("keeps what a name may hold and makes one line of the rest", () => {
    expect(tidyLabel("  Ventes,\n2026 — €  ")).toBe("Ventes, 2026 — €");
    expect(tidyLabel("a\u202Eb")).toBe("a b");
    expect(tidyLabel("x".repeat(200))).toHaveLength(80);
  });

  it("leaves nothing of what holds no name", () => {
    expect(tidyLabel(" \n\t ")).toBe("");
  });
});

describe("names, at their edges", () => {
  it("tidies words from elsewhere: one space for each run, cut to 80 without a space left at the end", () => {
    expect(tidyLabel("a  \t b")).toBe("a b");
    expect(tidyLabel(`  ${"a".repeat(79)} bcd`)).toBe("a".repeat(79));
    expect(tidyLabel("x".repeat(100))).toBe("x".repeat(80));
    // The spaces before are gone before the cut, not counted in it.
    expect(tidyLabel(` ${"y".repeat(80)}`)).toBe("y".repeat(80));
  });

  it("keeps a field's label without the spaces around it", () => {
    expect(columnLabelSchema.parse("  Price  ")).toBe("Price");
  });

  it("makes a column's name from a label: accents dropped, one underscore a run, a digit first only when it is first", () => {
    expect(deriveColumnName("Café crème", new Set())).toBe("cafe_creme");
    expect(deriveColumnName("Main-d'œuvre", new Set())).toBe("main_d_oeuvre");
    expect(deriveColumnName("Straße Øst", new Set())).toBe("strasse_ost");
    expect(deriveColumnName("Prix  --  TTC", new Set())).toBe("prix_ttc");
    expect(deriveColumnName("Q1 sales", new Set())).toBe("q1_sales");
    expect(deriveColumnName("1st", new Set())).toBe("f_1st");
  });

  it("numbers a name taken twice from 3, and refuses once 2 to 9,999 are all taken", () => {
    expect(deriveColumnName("Prix", new Set(["prix", "prix_2"]))).toBe(
      "prix_3",
    );
    const taken = new Set(["x"]);
    for (let suffix = 2; suffix < 10_000; suffix += 1) taken.add(`x_${suffix}`);
    expect(() => deriveColumnName("x", taken)).toThrow(
      expect.objectContaining({ code: "invalid_column" }),
    );
  });
});
