import { describe, expect, it } from "vitest";
import { pagerShown } from "./base-activity";

describe("pagerShown", () => {
  it("offers the pages once read, with somewhere to go", () => {
    expect(pagerShown({ next: "cursor" }, 0)).toBe(true);
    expect(pagerShown({ next: null }, 2)).toBe(true);
  });

  it("draws nothing while the page is read, nor with nowhere to go", () => {
    expect(pagerShown(undefined, 0)).toBe(false);
    expect(pagerShown(undefined, 1)).toBe(false);
    expect(pagerShown({ next: null }, 0)).toBe(false);
  });
});
