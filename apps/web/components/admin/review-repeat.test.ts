import { describe, expect, it } from "vitest";
import { repeatOf } from "./review-repeat";

describe("repeatOf", () => {
  it("reads a pace the reviews keep", () => {
    expect(repeatOf("3")).toBe(3);
    expect(repeatOf("12")).toBe(12);
  });

  it("gives none for anything else", () => {
    for (const value of ["", "2", "03", "3 months", "0"]) {
      expect(repeatOf(value)).toBeNull();
    }
  });
});
