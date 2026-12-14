import { describe, expect, it } from "vitest";
import { keysIn } from "./held-keys";

describe("keysIn", () => {
  it("reads one key, a list, and what a rollup joins", () => {
    expect(keysIn("u1")).toEqual(["u1"]);
    expect(keysIn(["u1", "u2"])).toEqual(["u1", "u2"]);
    expect(keysIn("u1, u2")).toEqual(["u1", "u2"]);
    // A lookup of a field that holds several: each row's, joined.
    expect(keysIn(["u1, u2", "u3"])).toEqual(["u1", "u2", "u3"]);
  });

  it("finds none where a value holds nothing", () => {
    for (const value of [null, undefined, "", [], [null], ", "]) {
      expect(keysIn(value)).toEqual([]);
    }
  });
});
