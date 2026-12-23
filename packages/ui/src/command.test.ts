import { describe, expect, it } from "vitest";
import { commandScore } from "./command";

describe("commandScore", () => {
  it("keeps an option whose text holds what was typed", () => {
    expect(commandScore("Invoices Sales", "inv")).toBeGreaterThan(0);
  });

  it("leaves out an option whose text does not hold it", () => {
    expect(commandScore("Invoices Sales", "zzz")).toBe(0);
  });

  it("leaves out letters that are only scattered through the text", () => {
    expect(
      commandScore("a bc de fgh ij klm no pqr st uvw xy z", "acfiknqtwz"),
    ).toBe(0);
    expect(
      commandScore(
        "administration admin Security Policy password session timeout",
        "Martin",
      ),
    ).toBe(0);
  });

  it("sets case and accents aside", () => {
    expect(commandScore("Inès Martin", "ines")).toBeGreaterThan(0);
  });

  it("takes several words in any order, each the start of one", () => {
    const apart = commandScore("Sales CRM Contacts", "contacts sal");
    expect(apart).toBeGreaterThan(0);
    expect(apart).toBeLessThan(commandScore("Sales CRM Contacts", "sales crm"));
    expect(commandScore("Sales CRM Contacts", "sales tacts")).toBe(0);
  });

  it("ranks a start above a word inside the text", () => {
    expect(commandScore("Invoices", "inv")).toBeGreaterThan(
      commandScore("Sales invoices", "inv"),
    );
  });

  it("keeps an option found elsewhere, after the poorest match", () => {
    const found = commandScore("row 1", "zzz", ["tdb:found"]);
    expect(found).toBeGreaterThan(0);
    const poor = commandScore("Sales invoices", "inv");
    expect(poor).toBeGreaterThan(0);
    expect(found).toBeLessThan(poor);
  });

  it("gives other keywords their usual weight", () => {
    expect(commandScore("Settings", "zzz", ["zzz"])).toBeGreaterThan(0);
  });
});
