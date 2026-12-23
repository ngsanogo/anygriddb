import { describe, expect, it } from "vitest";
import { rowStep } from "./row-address";

describe("the address of the row open in the panel", () => {
  it("adds one step to the table's, whatever rows are shown in turn", () => {
    expect(rowStep(null, "alpha", false)).toBe("push");
    expect(rowStep("alpha", "bravo", true)).toBe("replace");
    expect(rowStep("bravo", null, true)).toBe("back");
  });

  it("never goes back past a row opened by its link", () => {
    expect(rowStep("alpha", "bravo", false)).toBe("replace");
    expect(rowStep("alpha", null, false)).toBe("replace");
  });
});
