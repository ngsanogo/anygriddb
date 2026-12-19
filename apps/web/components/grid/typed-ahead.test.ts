import { describe, expect, it } from "vitest";
import type { KeyPress } from "./grid-keys";
import { typedAhead } from "./typed-ahead";

function press(key: string, held: Partial<KeyPress> = {}): KeyPress {
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...held,
  };
}

describe("typedAhead", () => {
  it("keeps the characters typed, in their order, and takes one back", () => {
    expect(typedAhead("", press("É", { shiftKey: true }))).toBe("É");
    expect(typedAhead("a", press(" "))).toBe("a ");
    expect(typedAhead("a ", press("😀"))).toBe("a 😀");
    expect(typedAhead("a😀", press("Backspace"))).toBe("a");
    expect(typedAhead("", press("Backspace"))).toBe("");
  });

  it("keeps the text through the keys that would leave the cell", () => {
    expect(typedAhead("a", press("Enter"))).toBe("a");
    expect(typedAhead("", press("Enter"))).toBe("");
    expect(typedAhead("a", press("Tab"))).toBe("a");
    expect(typedAhead("a", press("ArrowDown"))).toBe("a");
  });

  it("leaves the grid its other keys, and a shortcut", () => {
    expect(typedAhead("", press("ArrowDown"))).toBeUndefined();
    expect(typedAhead("a", press("Escape"))).toBeUndefined();
    expect(typedAhead("a", press("z", { ctrlKey: true }))).toBeUndefined();
    expect(typedAhead("a", press("v", { metaKey: true }))).toBeUndefined();
  });
});
