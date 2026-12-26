import { describe, expect, it } from "vitest";
import { linkedIds } from "./history-links.js";

describe("linkedIds", () => {
  it("reads one row, a short list, and what changed in a long one", () => {
    expect(linkedIds("a")).toEqual(["a"]);
    expect(linkedIds(["a", "b"])).toEqual(["a", "b"]);
    expect(linkedIds({ count: 900, removed: ["a"] })).toEqual(["a"]);
    expect(linkedIds({ count: 901, added: ["b", "c"] })).toEqual(["b", "c"]);
  });

  it("reads nothing where no row is named", () => {
    for (const side of [null, undefined, [], [1, null], { other: ["a"] }]) {
      expect(linkedIds(side)).toEqual([]);
    }
  });
});
