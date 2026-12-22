import { FIELD_TYPES } from "@tableurdb/core";
import { describe, expect, it } from "vitest";
import {
  FIELD_TYPES_BASE,
  KIND_COUNT,
  PLACE_COUNT,
  RECORD_COUNT,
} from "./showcase.js";

describe("the every-field base of a demo", () => {
  it("holds made-up kinds, places, and records, linked in order", () => {
    const [kinds, places, records] = FIELD_TYPES_BASE.tables;
    expect(kinds?.rows).toHaveLength(KIND_COUNT);
    expect(places?.rows).toHaveLength(PLACE_COUNT);
    expect(records?.rows).toHaveLength(RECORD_COUNT);
    expect(FIELD_TYPES_BASE.links).toHaveLength(4);
  });

  it("uses every kind of field the product knows", () => {
    const { tables, links = [], computed = [] } = FIELD_TYPES_BASE;
    const used = new Set<string>([
      ...tables.flatMap(({ columns }) => columns.map((c) => c.fieldType)),
      ...links.map(({ multiple }) =>
        multiple ? "relation_many_to_many" : "relation_one_to_many",
      ),
      ...computed.map(({ fn }) => (fn ? "rollup" : "lookup")),
    ]);
    expect(FIELD_TYPES.filter((type) => !used.has(type))).toEqual([]);
  });
});
