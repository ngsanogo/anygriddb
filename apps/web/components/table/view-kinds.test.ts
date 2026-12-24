import { VIEW_TYPES } from "@tableurdb/core";
import { describe, expect, it } from "vitest";
import { VIEW_ICONS, VIEW_LABELS, viewKind } from "./view-kinds";

describe("the kinds of view a table offers", () => {
  it("each have an icon and a name, in the order the server lists them", () => {
    expect(Object.keys(VIEW_ICONS)).toEqual([...VIEW_TYPES]);
    expect(Object.keys(VIEW_LABELS)).toEqual([...VIEW_TYPES]);
    expect(new Set(Object.values(VIEW_ICONS)).size).toBe(VIEW_TYPES.length);
  });

  it("are read as the server names them", () => {
    for (const type of VIEW_TYPES) expect(viewKind(type)).toBe(type);
  });

  it("are a grid for a name this page does not know, or none", () => {
    expect(viewKind("whiteboard")).toBe("grid");
    // A name every object answers for is no kind.
    expect(viewKind("constructor")).toBe("grid");
    expect(viewKind("")).toBe("grid");
    expect(viewKind(null)).toBe("grid");
    expect(viewKind(undefined)).toBe("grid");
  });
});
