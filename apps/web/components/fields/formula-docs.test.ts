import { readFileSync } from "node:fs";
import { checkFormula, FORMULA_FNS } from "@tableurdb/core";
import { describe, expect, it } from "vitest";
import { FORMULA_DOCS, formulaGroups } from "./formula-docs";

const FORMULAS_PAGE = readFileSync(
  new URL("../../../../docs/formulas.md", import.meta.url),
  "utf8",
);

/** The fields an example reads, as the editor would offer them. */
function refsOf(example: string) {
  return [...example.matchAll(/\{([^{}]+)\}/g)].map((match) => ({
    name: (match[1] ?? "").toLowerCase(),
    label: match[1] ?? "",
  }));
}

describe("formula help", () => {
  it("gives every function an example that parses and calls it", () => {
    for (const fn of FORMULA_FNS) {
      const { example } = FORMULA_DOCS[fn];
      expect(checkFormula(example, refsOf(example)), example).toBeNull();
      expect(example, fn).toContain(`${fn.toUpperCase()}(`);
    }
  });

  it("shows IS_ERROR on an error, which a division by zero is not", () => {
    // A division by zero is blank (ADR 0036): the example answered false.
    const { example } = FORMULA_DOCS.is_error;
    expect(example).toContain("ERROR(");
    expect(example).not.toBe("IS_ERROR({Price} / {Quantity})");
  });

  it("lists each function once, in one group", () => {
    const listed = formulaGroups().flatMap((group) => group.fns);
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual([...FORMULA_FNS].sort());
  });

  it("the public page names every function with the editor's example", () => {
    for (const fn of FORMULA_FNS) {
      const { example } = FORMULA_DOCS[fn];
      expect(FORMULAS_PAGE, fn).toContain(`\`${fn.toUpperCase()}(`);
      expect(FORMULAS_PAGE, fn).toContain(example);
    }
    const named = [...FORMULAS_PAGE.matchAll(/`([A-Z][A-Z0-9_]*)\(/g)].map(
      (match) => (match[1] ?? "").toLowerCase(),
    );
    expect([...new Set(named)].sort()).toEqual([...FORMULA_FNS].sort());
  });
});
