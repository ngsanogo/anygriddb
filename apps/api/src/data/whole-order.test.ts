import { AppError } from "@anygriddb/core";
import { describe, expect, it } from "vitest";
import { placesMoved } from "./whole-order.js";

const items = [
  { id: "a", position: 0 },
  { id: "b", position: 1 },
  { id: "c", position: 2 },
];

describe("placesMoved", () => {
  it("gives the places that change, and only them", () => {
    expect(placesMoved(items, ["a", "c", "b"])).toEqual([
      { id: "c", position: 1 },
      { id: "b", position: 2 },
    ]);
    expect(placesMoved(items, ["a", "b", "c"])).toEqual([]);
  });

  it("gives each its own place where several held the same", () => {
    const tied = items.map((item) => ({ ...item, position: 0 }));
    expect(placesMoved(tied, ["b", "a", "c"])).toEqual([
      { id: "a", position: 1 },
      { id: "c", position: 2 },
    ]);
  });

  it("refuses an order that forgets one, names one twice, or one from elsewhere", () => {
    for (const order of [
      ["a", "b"],
      ["a", "a", "b"],
      ["a", "b", "c", "c"],
      ["a", "b", "d"],
      ["a", "b", "c", "d"],
    ]) {
      expect(() => placesMoved(items, order)).toThrow(
        new AppError("invalid_order"),
      );
    }
  });
});
