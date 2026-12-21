import { describe, expect, it } from "vitest";
import { showsDashboards, treeWaits } from "./sidebar-dashboards-model";

describe("showsDashboards", () => {
  it("draws the line under the base on screen that has some or may make one", () => {
    expect(showsDashboards({ current: true, manage: false, count: 2 })).toBe(
      true,
    );
    expect(showsDashboards({ current: true, manage: true, count: 0 })).toBe(
      true,
    );
  });

  it("leaves it out under another base, or when there is nothing to open nor to make", () => {
    expect(showsDashboards({ current: false, manage: true, count: 3 })).toBe(
      false,
    );
    expect(showsDashboards({ current: true, manage: false, count: 0 })).toBe(
      false,
    );
  });
});

describe("treeWaits", () => {
  it("waits for the catalog, then for the names of the page's base", () => {
    expect(treeWaits({ catalog: false, baseShown: false, names: true })).toBe(
      true,
    );
    expect(treeWaits({ catalog: true, baseShown: true, names: false })).toBe(
      true,
    );
  });

  it("draws the tree once they are read, or when no base is on the page", () => {
    expect(treeWaits({ catalog: true, baseShown: true, names: true })).toBe(
      false,
    );
    expect(treeWaits({ catalog: true, baseShown: false, names: false })).toBe(
      false,
    );
  });
});
