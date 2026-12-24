import { describe, expect, it } from "vitest";
import { linkChange, readLongList } from "./link-trail";

const ids = (count: number) =>
  Array.from({ length: count }, (_, at) => `row-${String(at)}`);

describe("linkChange", () => {
  it("keeps a short list whole on both sides", () => {
    expect(linkChange(ids(99), ids(100))).toEqual({
      before: ids(99),
      after: ids(100),
    });
  });

  it("keeps a long one as its length and what joined or left it", () => {
    expect(linkChange(ids(100), ids(101))).toEqual({
      before: { count: 100, removed: [] },
      after: { count: 101, added: ["row-100"] },
    });
    // One takes another's place: the lengths alone would not tell.
    const swapped = ["other", ...ids(5000).slice(1)];
    const change = linkChange(ids(5000), swapped);
    expect(change).toEqual({
      before: { count: 5000, removed: ["row-0"] },
      after: { count: 5000, added: ["other"] },
    });
    expect(JSON.stringify(change).length).toBeLessThan(200);
  });

  it("says a long list emptied by the rows it lost", () => {
    expect(linkChange(ids(101), [])).toEqual({
      before: { count: 101, removed: ids(101) },
      after: { count: 0, added: [] },
    });
  });
});

describe("readLongList", () => {
  it("reads either side of a long list's change", () => {
    const { before, after } = linkChange(ids(200), ids(201));
    expect(readLongList(before)).toEqual({
      count: 200,
      removed: [],
      added: [],
    });
    expect(readLongList(after)).toEqual({
      count: 201,
      removed: [],
      added: ["row-200"],
    });
  });

  it("leaves a list, one id and anything else to their own reading", () => {
    for (const value of [ids(3), "row-1", null, {}, { count: "3" }, 3]) {
      expect(readLongList(value)).toBeUndefined();
    }
  });
});
