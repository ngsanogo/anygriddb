import { describe, expect, it } from "vitest";
import type { RowItem } from "../../lib/types";
import { neighbourPlace } from "./use-record-panel";

/** A view of `total` rows of which only these places are read. */
const view = (read: readonly number[], total: number) => ({
  total,
  rowAt: (index: number) =>
    read.includes(index) ? ({ id: `row-${index}` } as RowItem) : undefined,
  indexOfRow: (rowId: string) => read.find((index) => `row-${index}` === rowId),
});

describe("neighbourPlace", () => {
  it("gives the place beside, read yet or not", () => {
    const rows = view([0, 1, 99, 400], 1000);
    expect(neighbourPlace(rows, "row-0", 1)).toBe(1);
    // Row 100 is not read: it is next, not row 400.
    expect(neighbourPlace(rows, "row-99", 1)).toBe(100);
    expect(neighbourPlace(rows, "row-400", -1)).toBe(399);
  });

  it("stops at the view's ends", () => {
    const rows = view([0, 1, 2], 3);
    expect(neighbourPlace(rows, "row-0", -1)).toBeUndefined();
    expect(neighbourPlace(rows, "row-2", 1)).toBeUndefined();
  });

  it("goes past an estimated total when the row is there", () => {
    expect(neighbourPlace(view([0, 1, 2], 2), "row-1", 1)).toBe(2);
  });

  it("knows no neighbour of a row the view has not read", () => {
    expect(neighbourPlace(view([0], 10), "row-7", 1)).toBeUndefined();
  });
});
