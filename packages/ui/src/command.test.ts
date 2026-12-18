import { describe, expect, it } from "vitest";
import { commandScore } from "./command";

describe("commandScore", () => {
  it("keeps an option whose text holds what was typed", () => {
    expect(commandScore("Invoices Sales", "inv")).toBeGreaterThan(0);
  });

  it("leaves out an option whose text does not hold it", () => {
    expect(commandScore("Invoices Sales", "zzz")).toBe(0);
  });

  it("keeps an option found elsewhere, after the poorest match", () => {
    const found = commandScore("row 1", "zzz", ["ag:found"]);
    expect(found).toBeGreaterThan(0);
    // A match that skips across a long text scores little, and still more.
    const poor = commandScore(
      "a bc de fgh ij klm no pqr st uvw xy z",
      "acfiknqtwz",
    );
    expect(poor).toBeGreaterThan(0);
    expect(found).toBeLessThan(poor);
  });

  it("gives other keywords their usual weight", () => {
    expect(commandScore("Settings", "zzz", ["zzz"])).toBeGreaterThan(0);
  });
});
