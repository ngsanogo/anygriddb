import { describe, expect, it } from "vitest";
import { searchOf } from "./kept-search";

describe("searchOf", () => {
  const table = "/b/base-1/t/table-1";
  const searched = { text: "Lyon", by: "person-1" };
  const step = (pathname: string) => ({ pathname, state: { searched } });

  it("gives a search back to the person who made it, in any view", () => {
    expect(searchOf(step(table), table, "person-1")).toBe("Lyon");
    expect(searchOf(step(`${table}/view-2`), table, "person-1")).toBe("Lyon");
  });

  it("gives it to nobody else who signs in on the same tab", () => {
    expect(searchOf(step(table), table, "person-2")).toBe("");
    expect(searchOf(step(table), table, undefined)).toBe("");
    const none = { pathname: table, state: {} };
    expect(searchOf(none, table, "person-1")).toBe("");
    expect(searchOf(none, table, undefined)).toBe("");
  });

  it("says that a step is another page's, or another table's", () => {
    expect(searchOf(step("/b/base-1"), table, "person-1")).toBeNull();
    expect(searchOf(step(`${table}2/view`), table, "person-1")).toBeNull();
  });
});
