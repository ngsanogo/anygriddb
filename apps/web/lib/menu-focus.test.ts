import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onceMenuGivesBack } from "./menu-focus";

/** A page that says where its keyboard is: in a menu, or beside it. */
class FakePage extends EventTarget {
  activeElement: { closest: () => object | null } | null = null;

  focus(where: "menu" | "grid"): void {
    this.activeElement = { closest: () => (where === "menu" ? {} : null) };
    this.dispatchEvent(new Event("focusin"));
  }
}

let page: FakePage;

beforeEach(() => {
  vi.useFakeTimers();
  page = new FakePage();
  vi.stubGlobal("document", page);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("onceMenuGivesBack", () => {
  it("acts at once where no menu holds the keyboard", () => {
    const act = vi.fn();
    onceMenuGivesBack(act);
    page.focus("grid");
    onceMenuGivesBack(act);
    expect(act).toHaveBeenCalledTimes(2);
  });

  it("waits for the keyboard to leave the menu, and acts once", () => {
    page.focus("menu");
    const act = vi.fn();
    onceMenuGivesBack(act);
    page.focus("menu");
    expect(act).not.toHaveBeenCalled();
    page.focus("grid");
    page.focus("grid");
    vi.runAllTimers();
    expect(act).toHaveBeenCalledTimes(1);
  });

  it("acts anyway when the menu gives nothing back, and not once given up", () => {
    page.focus("menu");
    const act = vi.fn();
    onceMenuGivesBack(act);
    vi.runAllTimers();
    expect(act).toHaveBeenCalledTimes(1);

    const dropped = vi.fn();
    onceMenuGivesBack(dropped)();
    page.focus("grid");
    vi.runAllTimers();
    expect(dropped).not.toHaveBeenCalled();
  });
});
