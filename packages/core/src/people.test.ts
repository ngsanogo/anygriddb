import { describe, expect, it } from "vitest";
import { personIds } from "./people";

describe("personIds", () => {
  it("reads one account, a list, and what a rollup joins", () => {
    expect(personIds("u1")).toEqual(["u1"]);
    expect(personIds(["u1", "u2"])).toEqual(["u1", "u2"]);
    expect(personIds("u1, u2")).toEqual(["u1", "u2"]);
    // A lookup of a field that holds several: each row's, joined.
    expect(personIds(["u1, u2", "u3"])).toEqual(["u1", "u2", "u3"]);
  });

  it("names nobody where a value holds nothing", () => {
    for (const value of [null, undefined, "", [], [null], ", "]) {
      expect(personIds(value)).toEqual([]);
    }
  });
});
