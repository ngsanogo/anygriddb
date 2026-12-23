import { describe, expect, it } from "vitest";
import { groupedTables, tablesOnALine } from "./base-tables";

const folders = [
  { id: "stock", name: "Stock", position: 1 },
  { id: "sales", name: "Sales", position: 0 },
];

describe("groupedTables", () => {
  it("lists unfiled tables first, then each folder in its place", () => {
    expect(
      groupedTables(folders, [
        { id: "p", name: "Products", folderId: "stock" },
        { id: "c", name: "Companies", folderId: "sales" },
        { id: "n", name: "Notes", folderId: null },
        { id: "d", name: "Deals", folderId: "sales" },
      ]),
    ).toEqual([
      {
        folder: null,
        tables: [{ id: "n", name: "Notes", folderId: null }],
      },
      {
        folder: folders[1],
        tables: [
          { id: "c", name: "Companies", folderId: "sales" },
          { id: "d", name: "Deals", folderId: "sales" },
        ],
      },
      {
        folder: folders[0],
        tables: [{ id: "p", name: "Products", folderId: "stock" }],
      },
    ]);
  });

  it("leaves out a folder that holds no table the reader sees", () => {
    expect(
      groupedTables(folders, [
        { id: "n", name: "Notes", folderId: null },
        { id: "p", name: "Products", folderId: "stock" },
      ]),
    ).toEqual([
      {
        folder: null,
        tables: [{ id: "n", name: "Notes", folderId: null }],
      },
      {
        folder: folders[0],
        tables: [{ id: "p", name: "Products", folderId: "stock" }],
      },
    ]);
  });
});

describe("tablesOnALine", () => {
  it("keeps every table when they fit", () => {
    const groups = groupedTables(folders, [
      { id: "n", name: "Notes", folderId: null },
      { id: "p", name: "Products", folderId: "stock" },
    ]);
    expect(tablesOnALine(groups, 8)).toEqual({ groups, more: 0 });
  });

  it("stops at the limit and counts the rest", () => {
    const groups = groupedTables(folders, [
      { id: "n", name: "Notes", folderId: null },
      { id: "c", name: "Companies", folderId: "sales" },
      { id: "d", name: "Deals", folderId: "sales" },
      { id: "p", name: "Products", folderId: "stock" },
    ]);
    expect(tablesOnALine(groups, 2)).toEqual({
      groups: [
        {
          folder: null,
          tables: [{ id: "n", name: "Notes", folderId: null }],
        },
        {
          folder: folders[1],
          tables: [{ id: "c", name: "Companies", folderId: "sales" }],
        },
      ],
      more: 2,
    });
  });
});
