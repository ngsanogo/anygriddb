/**
 * The conformance suite (ADR 0005) plays every function of the formulas on
 * every engine: a function it does not play is compiled for five engines
 * and tried on none. A function added without a formula there fails here,
 * unless its line below says why it cannot be played on a client's table.
 */
import { readFileSync } from "node:fs";
import {
  FORMULA_FNS,
  formulaChildren,
  parseFormula,
  type FormulaExpr,
} from "@anygriddb/core";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/** What the suite cannot compare, and why. */
const NOT_PLAYED: Record<string, string> = {
  now: "moves with the clock between two engines' reads",
  autonumber: "AnyGridDB's own tables alone have one",
  created_time: "AnyGridDB's own tables alone keep it",
  last_modified_time: "AnyGridDB's own tables alone keep it",
};

/** The functions the formulas written in a test file call. */
function playedIn(source: string): Set<string> {
  const file = ts.createSourceFile("suite.ts", source, ts.ScriptTarget.Latest);
  const played = new Set<string>();
  const walk = (expr: FormulaExpr) => {
    if (expr.op === "call") played.add(expr.fn);
    if (expr.op === "if") played.add("if");
    for (const child of formulaChildren(expr)) walk(child);
  };
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const refs = [...node.text.matchAll(/\{([^}]+)\}/gu)].map(
        ([, name = ""]) => ({ name, label: name }),
      );
      try {
        walk(parseFormula(node.text, refs));
      } catch {
        // A text of the suite that is no formula.
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return played;
}

describe("the functions the conformance suite plays", () => {
  it("reads the functions a suite's formulas call, and only those", () => {
    const played = playedIn(
      'const F = ["SUM({n}, 1)", `IF({b}, LOWER({s}), "x")`, "not a formula ("];',
    );
    expect([...played].sort()).toEqual(["if", "lower", "sum"]);
  });

  it("plays every function on every engine, but those a client's table cannot", () => {
    const suite = readFileSync(
      new URL("./conformance.integration.test.ts", import.meta.url),
      "utf8",
    );
    const played = playedIn(suite);
    const unplayed = FORMULA_FNS.filter((fn) => !played.has(fn));
    expect(unplayed.sort()).toEqual(Object.keys(NOT_PLAYED).sort());
  });
});
