import { describe, expect, it } from "vitest";
import { notice } from "./notice";

describe("notice", () => {
  it("draws a warning on its surface, with its border", () => {
    expect(notice()).toBe(
      "rounded-sm border border-warning/40 bg-warning-surface px-3 py-2 text-sm",
    );
  });

  it("lets the place change the size and the room, not the warning", () => {
    const small = notice("text-xs", "px-4 py-3");
    expect(small).toContain("text-xs");
    expect(small).not.toContain("text-sm");
    expect(small).toContain("px-4 py-3");
    expect(small).not.toContain("px-3");
    expect(small).toContain("bg-warning-surface");
  });
});
