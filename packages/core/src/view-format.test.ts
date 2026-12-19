import { describe, expect, it } from "vitest";
import type { FilterEvalContext } from "./filter-eval";
import {
  formatRulesForReader,
  resolveCellFormat,
  rowFormats,
  type FormatRule,
} from "./view-format";
import { REMOVED_FIELD } from "./view-config";

const context: FilterEvalContext = {
  kinds: new Map([
    ["tension", "number"],
    ["age", "number"],
    ["note", "text"],
  ]),
  timeZone: "UTC",
};

const row = { tension: "14.2", age: "70", note: "suivi" };

const high: FormatRule = {
  filter: {
    conjunction: "and",
    conditions: [{ column: "tension", op: "gte", value: 14 }],
  },
  fields: ["tension"],
  style: { fill: "red", bold: true },
};

const mid: FormatRule = {
  filter: {
    conjunction: "and",
    conditions: [
      { column: "tension", op: "is_between", value: ["12", "13.9"] },
    ],
  },
  fields: ["tension"],
  style: { fill: "orange" },
};

describe("resolveCellFormat", () => {
  it("paints the named field when the value is past the threshold", () => {
    expect(resolveCellFormat(row, "tension", [high, mid], context)).toEqual({
      fill: "red",
      bold: true,
    });
  });

  it("takes the other range, and leaves a field the rule does not name", () => {
    const calm = { ...row, tension: "12.4" };
    expect(resolveCellFormat(calm, "tension", [high, mid], context)).toEqual({
      fill: "orange",
    });
    expect(
      resolveCellFormat(row, "note", [high, mid], context),
    ).toBeUndefined();
  });

  it("needs every condition of an and", () => {
    const both: FormatRule = {
      filter: {
        conjunction: "and",
        conditions: [
          { column: "tension", op: "gte", value: 14 },
          { column: "age", op: "gte", value: 65 },
        ],
      },
      fields: ["tension"],
      style: { italic: true },
    };
    expect(resolveCellFormat(row, "tension", [both], context)).toEqual({
      italic: true,
    });
    expect(
      resolveCellFormat({ ...row, age: "40" }, "tension", [both], context),
    ).toBeUndefined();
  });

  it("lets a later rule set a property the first left open, unless it stops", () => {
    const boldOnly: FormatRule = {
      ...high,
      style: { bold: true },
    };
    const fillLater: FormatRule = {
      ...high,
      style: { fill: "red" },
    };
    expect(
      resolveCellFormat(row, "tension", [boldOnly, fillLater], context),
    ).toEqual({ bold: true, fill: "red" });
    expect(
      resolveCellFormat(
        row,
        "tension",
        [{ ...boldOnly, stop: true }, fillLater],
        context,
      ),
    ).toEqual({ bold: true });
  });

  it("paints nothing when a condition names a field that is gone", () => {
    const gone: FormatRule = {
      ...high,
      filter: {
        conjunction: "and",
        conditions: [
          { column: "tension", op: "gte", value: 14 },
          { column: REMOVED_FIELD, op: "is_empty" },
        ],
      },
    };
    expect(resolveCellFormat(row, "tension", [gone], context)).toBeUndefined();
  });
});

describe("rowFormats", () => {
  it("gives a style for each painted field and nothing else", () => {
    expect(rowFormats(row, ["tension", "note"], [high], context)).toEqual({
      tension: { fill: "red", bold: true },
    });
  });
});

describe("formatRulesForReader", () => {
  it("drops a rule that names a hidden field, and keeps the others", () => {
    const onAge: FormatRule = {
      filter: {
        conjunction: "and",
        conditions: [{ column: "age", op: "gte", value: 65 }],
      },
      fields: ["tension"],
      style: { fill: "yellow" },
    };
    expect(formatRulesForReader([high, onAge], new Set(["age"]))).toEqual([
      high,
    ]);
    expect(formatRulesForReader([onAge], new Set(["age"]))).toBeUndefined();
  });
});
