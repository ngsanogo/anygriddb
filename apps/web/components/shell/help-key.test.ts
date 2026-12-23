import { describe, expect, it } from "vitest";
import { asksForHelp } from "./help-key";

const heard = (key: string, held: object = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  defaultPrevented: false,
  ...held,
});

describe("asksForHelp", () => {
  it("takes ? where nobody types, and Ctrl or Cmd / anywhere", () => {
    expect(asksForHelp(heard("?"), false)).toBe(true);
    for (const typing of [true, false]) {
      expect(asksForHelp(heard("/", { ctrlKey: true }), typing)).toBe(true);
      expect(asksForHelp(heard("/", { metaKey: true }), typing)).toBe(true);
    }
  });

  it("leaves a text its ?, and a / alone", () => {
    expect(asksForHelp(heard("?"), true)).toBe(false);
    expect(asksForHelp(heard("/"), false)).toBe(false);
    expect(asksForHelp(heard("?", { ctrlKey: true }), false)).toBe(false);
  });

  it("leaves a key that something on the page took, a cell's first letter", () => {
    const taken = { defaultPrevented: true };
    expect(asksForHelp(heard("?", taken), false)).toBe(false);
    expect(asksForHelp(heard("/", { ...taken, ctrlKey: true }), false)).toBe(
      false,
    );
  });
});
