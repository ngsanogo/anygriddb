import { describe, expect, it } from "vitest";
import { offersWholeRow } from "./put-back";

const TYPES = new Map([
  ["name", "text"],
  ["notes", "long_text"],
  ["budget", "number"],
  ["samples", "relation_many_to_many"],
  ["boxes", "relation_many_to_many"],
]);

/** The reader writes the name and the notes; the budget is only shown. */
const offered = (...changed: string[]) =>
  offersWholeRow({
    changed,
    typeOf: (name) => TYPES.get(name),
    puttable: (name) => name === "name" || name === "notes",
  });

describe("offersWholeRow", () => {
  it("offers a row that changed in several fields, or only moved", () => {
    expect(offered("name", "notes")).toBe(true);
    expect(offered()).toBe(true);
  });

  it("leaves one field that offers itself to do it", () => {
    expect(offered("name")).toBe(false);
  });

  it("offers the row when the field changed cannot be put back alone", () => {
    expect(offered("budget")).toBe(true);
    // A field since deleted.
    expect(offered("gone")).toBe(true);
  });

  it("offers nothing when it changed only links the row does not hold", () => {
    expect(offered("samples")).toBe(false);
    expect(offered("samples", "boxes")).toBe(false);
    expect(offered("samples", "name")).toBe(true);
  });
});
