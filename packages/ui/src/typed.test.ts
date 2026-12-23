import { describe, expect, it } from "vitest";
import { DialogWork, isTypedField } from "./typed";

describe("what a dialog holds", () => {
  const field = (value: string) => ({ value, isConnected: true });

  it("is held while a field holds other text than it did", () => {
    const typed = new DialogWork();
    const name = field("Old");
    typed.meet(name);
    expect(typed.held()).toBe(false);
    name.value = "New";
    // Come back to, the field is still compared with what it held first.
    typed.meet(name);
    expect(typed.held()).toBe(true);
  });

  it("is not held once taken back, or with its field", () => {
    const typed = new DialogWork();
    const name = field("");
    typed.meet(name);
    name.value = "x";
    name.value = "";
    expect(typed.held()).toBe(false);
    name.value = "x";
    name.isConnected = false;
    expect(typed.held()).toBe(false);
  });

  it("is not held once saved, until it changes again", () => {
    const typed = new DialogWork();
    const name = field("Old");
    typed.meet(name);
    name.value = "New";
    typed.settle(name);
    expect(typed.held()).toBe(false);
    name.value = "Newer";
    expect(typed.held()).toBe(true);
    // A field never met, such as a search, stays out of it.
    const search = field("north");
    typed.settle(search);
    search.value = "south";
    name.value = "New";
    expect(typed.held()).toBe(false);
  });

  it("is held while a draft is, whatever its fields hold", () => {
    const work = new DialogWork();
    const letGoFormula = work.hold();
    const letGoRules = work.hold();
    expect(work.held()).toBe(true);
    letGoFormula();
    // Let go twice, it takes nothing from the other.
    letGoFormula();
    expect(work.held()).toBe(true);
    letGoRules();
    expect(work.held()).toBe(false);
  });

  it("counts neither a search, a password, nor a box", () => {
    expect(isTypedField("text", false)).toBe(true);
    expect(isTypedField("textarea", false)).toBe(true);
    expect(isTypedField("text", true)).toBe(false);
    for (const type of ["password", "checkbox", "radio", "file", "search"]) {
      expect(isTypedField(type, false), type).toBe(false);
    }
  });
});
