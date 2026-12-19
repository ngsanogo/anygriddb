import { describe, expect, it } from "vitest";
import { dateKey } from "./date-separators";

describe("dateKey", () => {
  it("goes to the next part once this one is written", () => {
    for (const typed of ["/", ".", "-", " ", ":", "\u00a0"]) {
      expect(dateKey(typed, true), typed).toBe("next");
    }
  });

  it("drops the separator that comes after a part that moved on by itself", () => {
    expect(dateKey("/", false)).toBe("drop");
    expect(dateKey(" ", false)).toBe("drop");
  });

  it("leaves the field what it reads: digits, and the letters of AM and PM", () => {
    expect(dateKey("5", false)).toBe("take");
    expect(dateKey("5", true)).toBe("take");
    expect(dateKey("p", true)).toBe("take");
  });
});
