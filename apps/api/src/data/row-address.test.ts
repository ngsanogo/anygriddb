import { describe, expect, it } from "vitest";
import { rowAddress } from "./row-address.js";

describe("rowAddress", () => {
  const table = { id: "t1", baseId: "b1" };

  it("names the base, the table and the row", () => {
    expect(rowAddress("https://grid.example.org", table, "42")).toBe(
      "https://grid.example.org/b/b1/t/t1?row=42",
    );
  });

  it("names the tab of the row's panel, for a notice answered there", () => {
    const address = new URL(
      rowAddress("https://grid.example.org", table, "a&on=x", "proposals"),
    );
    expect([...address.searchParams]).toEqual([
      ["row", "a&on=x"],
      ["on", "proposals"],
    ]);
  });

  it("carries a client's key whole, whatever its characters", () => {
    for (const key of ['["AB & C",2]', "a#b", "50%", "x=1&row=2", "é +"]) {
      const address = new URL(
        rowAddress("https://grid.example.org", table, key),
      );
      expect(address.pathname).toBe("/b/b1/t/t1");
      expect([...address.searchParams]).toEqual([["row", key]]);
    }
  });
});
