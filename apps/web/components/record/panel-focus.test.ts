import { describe, expect, it } from "vitest";
import { givesKeyboardBack, takesKeyboard, waitsForMenu } from "./panel-focus";

describe("takesKeyboard", () => {
  it("takes it when a row opens from the page, or from nowhere", () => {
    expect(takesKeyboard("page")).toBe(true);
    expect(takesKeyboard("nowhere")).toBe(true);
  });

  it("leaves it where it is in the panel: on the button to the next row", () => {
    expect(takesKeyboard("panel")).toBe(false);
  });
});

describe("givesKeyboardBack", () => {
  it("gives it back to what opened the row, once closing left it nowhere", () => {
    expect(givesKeyboardBack("nowhere", true)).toBe(true);
  });

  it("keeps the place of a person who went on to something else", () => {
    expect(givesKeyboardBack("page", true)).toBe(false);
  });

  it("gives it to nothing when what opened the row is gone", () => {
    expect(givesKeyboardBack("nowhere", false)).toBe(false);
  });
});

describe("waitsForMenu", () => {
  it("waits when a menu's entry opened the row, for the place the menu gives back", () => {
    expect(takesKeyboard("menu")).toBe(true);
    expect(waitsForMenu("menu")).toBe(true);
  });

  it("takes the keyboard at once from the page, or from nowhere", () => {
    expect(waitsForMenu("page")).toBe(false);
    expect(waitsForMenu("nowhere")).toBe(false);
  });
});
