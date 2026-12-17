import { describe, expect, it } from "vitest";
import type { Binding } from "./rbac";
import {
  hiddenByEveryView,
  viewAllowance,
  widestViewFilter,
} from "./view-allowance";

const table = "00000000-0000-4000-8000-000000000010";
const base = "00000000-0000-4000-8000-000000000020";
const grid = "00000000-0000-4000-8000-000000000030";
const board = "00000000-0000-4000-8000-000000000031";

function onTable(views: readonly string[] | null): Binding {
  return {
    role: "editor",
    scope: "table",
    scopeId: table,
    ...(views === null ? {} : { views }),
  };
}

describe("which shared views a reader may open", () => {
  it("keeps every view when no list is set, or a base role is open", () => {
    expect(viewAllowance([onTable(null)], table, base)).toBeNull();
    expect(
      viewAllowance(
        [onTable([grid]), { role: "viewer", scope: "base", scopeId: base }],
        table,
        base,
      ),
    ).toBeNull();
  });

  it("unions the lists, and keeps a reader with no read out of the question", () => {
    expect(
      viewAllowance([onTable([grid]), onTable([board, grid])], table, base),
    ).toEqual([grid, board]);
    expect(
      viewAllowance(
        [
          {
            role: "viewer",
            scope: "table",
            scopeId: table,
            views: [grid],
            entrusted: [],
          },
        ],
        table,
        base,
      ),
    ).toBeNull();
  });
});

describe("the floor under a personal view", () => {
  it("shows a row any allowed view shows, and a field only when one view shows it", () => {
    expect(
      widestViewFilter([
        {
          conjunction: "and",
          conditions: [{ column: "team", op: "is", value: "North" }],
        },
        undefined,
      ]),
    ).toBeUndefined();
    expect(
      widestViewFilter([
        {
          conjunction: "and",
          conditions: [{ column: "team", op: "is", value: "North" }],
        },
      ])?.conditions,
    ).toHaveLength(1);
    expect(hiddenByEveryView([{ hiddenFields: ["salary"] }, {}])).toEqual(
      new Set(),
    );
    expect(
      hiddenByEveryView([
        { hiddenFields: ["salary", "notes"] },
        { hiddenFields: ["salary"] },
      ]),
    ).toEqual(new Set(["salary"]));
  });
});
