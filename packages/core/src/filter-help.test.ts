import { describe, expect, it } from "vitest";
import {
  type FilterKind,
  filterInputSchema,
  MAX_FILTER_CONDITIONS,
  OPERATORS_BY_KIND,
} from "./filter";
import { filterFault, filterKindNote, filterNote } from "./filter-help";

const one = (condition: unknown) => ({
  conjunction: "and",
  conditions: [condition],
});

describe("what a filter's refusal says", () => {
  it("says nothing of a filter that is right, at any depth", () => {
    for (const filter of [
      one({ column: "cost", op: "gt", value: 5 }),
      one({ column: "due", op: "is_after", value: { mode: "today" } }),
      one(one({ column: "title", op: "is_not_empty" })),
      { conjunction: "or", conditions: [] },
    ]) {
      expect(filterFault(filter)).toBeUndefined();
    }
  });

  it("says what a group is when none was sent", () => {
    for (const sent of [{ cost: 12 }, [], "cost > 5", null, 3]) {
      expect(filterFault(sent)).toContain(
        'a group is {"conjunction": "and" or "or"',
      );
    }
  });

  it("tells the place, as deep as it is, and what goes there", () => {
    const fault = (condition: unknown) => filterFault(one(one(condition)));
    const at = "conditions.0.conditions.0";
    const operators = fault({ column: "cost", op: "equals", value: 5 });
    expect(operators).toContain(`${at}.op: one of is, is_not, `);
    expect(operators).toContain(", is_between, ");
    expect(fault({ field: "cost", op: "gt", value: 5 })).toBe(
      `${at}.column: the name of a field, never its label`,
    );
    expect(fault({ column: "Seen on", op: "is_empty" })).toBe(
      `${at}.column: the name of a field, never its label`,
    );
    expect(fault({ column: "cost", op: "gt", value: { gt: 5 } })).toContain(
      `${at}.value: a text, a number`,
    );
    expect(fault({ column: "cost", op: "gt", value: 5, not: true })).toBe(
      `${at}: a condition is {"column", "op", "value"}`,
    );
    expect(fault("cost > 5")).toBe(
      `${at}: a condition is {"column", "op", "value"}`,
    );
    expect(fault({ conjunction: "nor", conditions: [] })).toContain(
      `${at}.conjunction: a group is`,
    );
  });

  it("says nothing back of what was typed", () => {
    for (const sent of [
      { secret: "hunter2" },
      one({ secret: "hunter2" }),
      one({ column: "Secret hunter2", op: "is", value: "hunter2" }),
      one({ column: "a", op: "hunter2", value: "hunter2" }),
      one({ column: "a", op: "is", value: { hunter2: "hunter2" } }),
      one({ column: "a", op: "is", value: 1, hunter2: 1 }),
    ]) {
      const said = filterFault(sent);
      expect(said).toBeTruthy();
      expect(said).not.toContain("hunter2");
      expect(said).not.toContain("secret");
    }
  });

  it("says the ceilings and a range's two ends", () => {
    const condition = { column: "a", op: "is", value: "b" };
    expect(
      filterFault({
        conjunction: "or",
        conditions: [
          { conjunction: "and", conditions: Array(60).fill(condition) },
          { conjunction: "and", conditions: Array(60).fill(condition) },
        ],
      }),
    ).toBe(`5 levels and ${MAX_FILTER_CONDITIONS} conditions at most`);
    expect(filterFault(one({ ...condition, op: "is_between" }))).toContain(
      "two ends",
    );
  });
});

describe("a filter in words", () => {
  it("names every kind, with the operators it takes and no other", () => {
    for (const [kind, operators] of Object.entries(OPERATORS_BY_KIND)) {
      expect(filterKindNote(kind as FilterKind)).toContain(
        `takes ${operators.join(", ")}, with `,
      );
      expect(filterNote()).toMatch(new RegExp(`[. ]${kind}( and \\w+)?: `));
    }
  });

  it("gives examples that are taken as they are written", () => {
    const example = /such as (\{.*?\]\})\./.exec(filterNote())?.[1];
    expect(filterInputSchema.safeParse(JSON.parse(example ?? "")).success).toBe(
      true,
    );
    const values = filterKindNote("date").match(/\{[^}]*\}/g) ?? [];
    expect(values.length).toBeGreaterThan(2);
    for (const value of values) {
      expect(
        filterFault(one({ column: "due", op: "is", value: JSON.parse(value) })),
        value,
      ).toBeUndefined();
    }
  });
});
