import { describe, expect, it } from "vitest";
import { clearance } from "./table-clearance";

const box = (top: number, left: number, bottom: number, right: number) => ({
  top,
  left,
  bottom,
  right,
});
// A table from 500 to 1200 across, its header to 40 down, its actions from
// 1000 to its end.
const table = box(0, 500, 600, 1200);
const staying = { head: box(0, 500, 40, 1200), end: box(0, 1000, 600, 1200) };

describe("a table's clearance of what stays", () => {
  it("brings a target under the actions left of them, and one under the header below it", () => {
    expect(clearance(box(50, 950, 80, 1060), staying, table, false)).toEqual({
      up: 0,
      right: 60,
    });
    expect(clearance(box(20, 600, 50, 700), staying, table, false)).toEqual({
      up: 20,
      right: 0,
    });
  });

  it("moves nothing for a target clear of both, nor up and down for the header's own", () => {
    expect(clearance(box(50, 600, 80, 700), staying, table, false)).toEqual({
      up: 0,
      right: 0,
    });
    expect(clearance(box(10, 600, 30, 700), staying, table, true)).toEqual({
      up: 0,
      right: 0,
    });
    expect(
      clearance(box(50, 600, 80, 700), { head: undefined }, table, false),
    ).toEqual({ up: 0, right: 0 });
  });

  it("never scrolls a target wider than the room past its own start", () => {
    expect(clearance(box(50, 520, 80, 1100), staying, table, false)).toEqual({
      up: 0,
      right: 20,
    });
  });
});
