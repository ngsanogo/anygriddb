import { describe, expect, it } from "vitest";
import { frenchTypographySlip } from "./french-typography";

describe("French typography", () => {
  it("takes non-breaking spaces before the high marks, inside quotes, and a typographic apostrophe", () => {
    expect(
      frenchTypographySlip(
        "Le lien\u00a0: https://example.org/a?b=1\u00a0; non, «\u00a0Ventes\u00a0» d’abord\u00a0!",
      ),
    ).toBe(null);
    expect(frenchTypographySlip("Filtre\u00a0: x != 1, ?records=2")).toBe(null);
  });

  it("names a breaking space before a mark, inside quotes, and a straight apostrophe", () => {
    expect(frenchTypographySlip("prévenez-le : maintenant")).toContain(
      "prévenez-le :",
    );
    expect(frenchTypographySlip("cette heure ; le journal")).toContain(" ;");
    expect(frenchTypographySlip("« Ventes\u00a0»")).toContain("« V");
    expect(frenchTypographySlip("l'instance")).toContain("l'i");
  });
});
