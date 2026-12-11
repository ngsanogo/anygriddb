import { describe, expect, it } from "vitest";
import { ratingKeyAction } from "./rating-keys";

const press = (key: string, shiftKey = false) => ({ key, shiftKey });
const cell = { current: 3, max: 5, commits: true, cancels: true };
const form = { current: 3, max: 5, commits: false, cancels: false };

describe("a rating's keys", () => {
  it("sets the rating from the arrows, Home, End and the digits, within its bounds", () => {
    expect(ratingKeyAction(press("ArrowRight"), form)).toEqual({
      kind: "set",
      value: 4,
    });
    expect(ratingKeyAction(press("ArrowDown"), form)).toEqual({
      kind: "set",
      value: 2,
    });
    expect(ratingKeyAction(press("ArrowUp"), { ...form, current: 5 })).toEqual({
      kind: "set",
      value: 5,
    });
    expect(
      ratingKeyAction(press("ArrowLeft"), { ...form, current: 0 }),
    ).toEqual({ kind: "set", value: 0 });
    expect(ratingKeyAction(press("Home"), form)).toEqual({
      kind: "set",
      value: 0,
    });
    expect(ratingKeyAction(press("End"), form)).toEqual({
      kind: "set",
      value: 5,
    });
    expect(ratingKeyAction(press("9"), form)).toEqual({
      kind: "set",
      value: 5,
    });
    expect(ratingKeyAction(press("0"), form)).toEqual({
      kind: "set",
      value: null,
    });
    expect(ratingKeyAction(press("a"), form)).toBeNull();
  });

  it("in a cell, keeps the rating on Enter and Tab, toward the next cell, and gives it up on Escape", () => {
    expect(ratingKeyAction(press("Enter"), cell)).toEqual({
      kind: "commit",
      move: "down",
    });
    expect(ratingKeyAction(press("Tab"), cell)).toEqual({
      kind: "commit",
      move: "right",
    });
    expect(ratingKeyAction(press("Tab", true), cell)).toEqual({
      kind: "commit",
      move: "left",
    });
    expect(ratingKeyAction(press("Escape"), cell)).toEqual({
      kind: "cancel",
    });
  });

  it("in a form, leaves Tab, Enter and Escape to the page: the keyboard goes on", () => {
    expect(ratingKeyAction(press("Tab"), form)).toBeNull();
    expect(ratingKeyAction(press("Tab", true), form)).toBeNull();
    expect(ratingKeyAction(press("Enter"), form)).toBeNull();
    expect(ratingKeyAction(press("Escape"), form)).toBeNull();
  });
});
