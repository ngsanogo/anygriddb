import type { EngineCatalog, FormatRule } from "@anygriddb/core";
import { describe, expect, it } from "vitest";
import { paintedShareRows } from "./share-format.js";

const engine: EngineCatalog = {
  table: {
    id: "t1",
    storage: "native",
    physicalName: "t_visits",
    primaryColumn: "name",
    columns: (
      [
        ["name", "text"],
        ["tension", "number"],
        ["salary", "number"],
      ] as const
    ).map(([name, fieldType]) => ({
      id: name,
      name,
      label: name,
      fieldType,
      config: {},
    })),
  },
  tables: new Map(),
  readable: () => true,
};

const past = (column: string, value: number): FormatRule["filter"] => ({
  conjunction: "and",
  conditions: [{ column, op: "gte", value }],
});

const rows = [
  { id: "1", name: "Ana", tension: "15", salary: "90000" },
  { id: "2", name: "Bo", tension: "11", salary: "90000" },
];

const painted = (rules: FormatRule[], fields = ["name", "tension"]) =>
  paintedShareRows(rows as never, engine, fields, rules, "UTC").map(
    (row) => (row as Record<string, unknown>).ag_format,
  );

describe("the rows a public link is given", () => {
  it("carry the style of the fields it shows, where a rule matches", () => {
    const rule: FormatRule = {
      filter: past("tension", 14),
      fields: ["tension"],
      style: { fill: "red", bold: true },
    };
    expect(painted([rule])).toEqual([
      { tension: { fill: "red", bold: true } },
      undefined,
    ]);
  });

  it("are not painted by a condition on a field it does not show", () => {
    const rule: FormatRule = {
      filter: past("salary", 80_000),
      fields: "row",
      style: { fill: "red" },
    };
    expect(painted([rule])).toEqual([undefined, undefined]);
  });

  it("say nothing of a field it does not show that a rule paints too", () => {
    const rule: FormatRule = {
      filter: past("tension", 14),
      fields: ["tension", "salary"],
      style: { fill: "red" },
    };
    expect(painted([rule])).toEqual([{ tension: { fill: "red" } }, undefined]);
  });
});
