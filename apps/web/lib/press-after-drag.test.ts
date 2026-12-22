import { describe, expect, it } from "vitest";
import { pressAfterDrag } from "./press-after-drag";

describe("pressAfterDrag", () => {
  it("owes the press that follows a drag when the browser sent none", () => {
    const press = pressAfterDrag();
    press.dragEnded();
    expect(press.mousePressed(0)).toBe(true);
  });

  it("owes it once: the press after that one is the browser's again", () => {
    const press = pressAfterDrag();
    press.dragEnded();
    expect(press.mousePressed(0)).toBe(true);
    expect(press.mousePressed(0)).toBe(false);
  });

  it("owes nothing when the browser sent the press itself", () => {
    const press = pressAfterDrag();
    press.dragEnded();
    press.pointerPressed();
    expect(press.mousePressed(0)).toBe(false);
  });

  it("owes nothing where nothing was dragged", () => {
    const press = pressAfterDrag();
    expect(press.mousePressed(0)).toBe(false);
  });

  it("owes nothing to another button, nor to the press after it", () => {
    const press = pressAfterDrag();
    press.dragEnded();
    expect(press.mousePressed(2)).toBe(false);
    expect(press.mousePressed(0)).toBe(false);
  });

  it("owes it again after each drag", () => {
    const press = pressAfterDrag();
    press.dragEnded();
    expect(press.mousePressed(0)).toBe(true);
    press.dragEnded();
    expect(press.mousePressed(0)).toBe(true);
  });
});
