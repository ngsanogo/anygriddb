import { describe, expect, it } from "vitest";
import { groupedTables, tablesOnALine } from "./base-tables";

const folders = [
  { id: "sales", name: "Sales" },
  { id: "stock", name: "Stock" },
];
const table = (name: string, folderId: string | null = null) => ({
  id: name.toLowerCase(),
  name,
  folderId,
});
const notes = table("Notes");
const companies = table("Companies", "sales");
const deals = table("Deals", "sales");
const products = table("Products", "stock");

describe("groupedTables", () => {
  it("lists each folder in its place, then the unfiled tables", () => {
    expect(groupedTables(folders, [products, companies, notes, deals])).toEqual(
      [
        { folder: folders[0], tables: [companies, deals] },
        { folder: folders[1], tables: [products] },
        { folder: null, tables: [notes] },
      ],
    );
  });

  it("leaves out a folder that holds no table the reader sees", () => {
    expect(groupedTables(folders, [notes, products])).toEqual([
      { folder: folders[1], tables: [products] },
      { folder: null, tables: [notes] },
    ]);
    expect(groupedTables(folders, [])).toEqual([]);
  });
});

describe("tablesOnALine", () => {
  it("keeps every table when they fit", () => {
    const groups = groupedTables(folders, [notes, products]);
    expect(tablesOnALine(groups, 8)).toEqual({ groups, more: 0 });
  });

  it("stops at the limit and counts the rest", () => {
    const groups = groupedTables(folders, [notes, companies, deals, products]);
    expect(tablesOnALine(groups, 1)).toEqual({
      groups: [{ folder: folders[0], tables: [companies] }],
      more: 3,
    });
    expect(tablesOnALine(groups, 3)).toEqual({
      groups: [
        { folder: folders[0], tables: [companies, deals] },
        { folder: folders[1], tables: [products] },
      ],
      more: 1,
    });
  });
});
