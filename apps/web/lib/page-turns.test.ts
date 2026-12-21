import { describe, expect, it } from "vitest";
import { pageTurns } from "./page-turns";

describe("pageTurns", () => {
  it("goes back from a later page, and on while there is a next one", () => {
    expect(pageTurns(["a"], { next: "b" }, false)).toEqual({
      back: true,
      on: "b",
    });
    expect(pageTurns([], { next: null }, false)).toEqual({
      back: false,
      on: null,
    });
  });

  it("goes nowhere while a page is being turned", () => {
    expect(pageTurns(["a"], { next: "b" }, true)).toEqual({
      back: false,
      on: null,
    });
  });
});
