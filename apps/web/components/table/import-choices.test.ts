import { describe, expect, it } from "vitest";
import type { CatalogColumn } from "../../lib/types";
import {
  initialChoices,
  initialKey,
  leftOut,
  wholeDayZone,
  writableColumns,
} from "./import-choices";

const field = (name: string, fieldType: string, extra = {}) =>
  ({
    name,
    label: name.toUpperCase(),
    fieldType,
    ...extra,
  }) as unknown as CatalogColumn;

const FIELDS = [
  field("title", "text"),
  field("amount", "number"),
  field("total", "formula"),
  field("supplier", "relation_many_to_many"),
  field("owner", "relation_one_to_many", { insertable: true }),
  field("papers", "attachment"),
  field("made", "created_time"),
];

/** What a file of these headers gives, each read as text. */
const chosen = (headers: string[], into: CatalogColumn[] | null) =>
  initialChoices(
    { headers, inferred: headers.map(() => ({ fieldType: "text" })) },
    into,
  ).map((choice) => choice.target);

describe("where a file's columns go", () => {
  it("names the fields an import writes, by their label or their name", () => {
    const into = writableColumns(FIELDS, false);
    expect(chosen(["TITLE", " amount "], into)).toEqual(["title", "amount"]);
  });

  it("leaves out what the table's own export holds and no import writes", () => {
    const into = writableColumns(FIELDS, false);
    expect(
      chosen(["title", "total", "supplier", "papers", "made", "other"], into),
    ).toEqual(["title", "", "", "", "", ""]);
  });

  it("writes the key of a client's table, and makes a field in a new one", () => {
    expect(chosen(["owner"], writableColumns(FIELDS, true))).toEqual(["owner"]);
    expect(chosen(["owner"], writableColumns(FIELDS, false))).toEqual([""]);
    expect(chosen(["title", "total"], null)).toEqual(["new", "new"]);
  });
});

describe("why a column is left out", () => {
  it("says what its field holds", () => {
    expect(leftOut("TOTAL", FIELDS)).toBe("calculated");
    expect(leftOut("made", FIELDS)).toBe("calculated");
    expect(leftOut("Supplier", FIELDS)).toBe("link");
    expect(leftOut("papers", FIELDS)).toBe("file");
  });

  it("says nothing of a field an import writes, nor of an unknown name", () => {
    expect(leftOut("title", FIELDS)).toBeUndefined();
    expect(leftOut("other", FIELDS)).toBeUndefined();
  });
});

describe("the column an import starts matched on", () => {
  const headers = ["Title", "Start", "Identifier"];
  const choices = (last: string) =>
    ["title", "start", last].map((target) => ({
      target,
      label: target,
      fieldType: "text",
    }));

  it("is a calendar's identifier, once it goes to a field", () => {
    expect(initialKey({ format: "ics", headers }, choices("identifier"))).toBe(
      "2",
    );
  });

  it("is none for a calendar whose identifier goes nowhere, or to a field to make", () => {
    expect(initialKey({ format: "ics", headers }, choices(""))).toBe("");
    expect(initialKey({ format: "ics", headers }, choices("new"))).toBe("");
    expect(initialKey({ format: "ics", headers: [] }, [])).toBe("");
  });

  it("is none for any other file: its rows are added", () => {
    expect(initialKey({ format: "csv", headers }, choices("identifier"))).toBe(
      "",
    );
  });
});

describe("the zone a calendar's whole days are kept in", () => {
  const reader = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const starting = (target: string, fieldType: string) => [
    { target: "new", label: "Title", fieldType: "text" },
    { target, label: "Start", fieldType },
  ];
  const into = [
    field("day", "date", { config: {} }),
    field("at", "datetime", { config: {} }),
    field("there", "datetime", {
      config: { date: { timeZone: "Pacific/Auckland" } },
    }),
  ];
  const ics = { format: "ics" };

  it("is the reader's, or the field's own", () => {
    expect(wholeDayZone(ics, starting("new", "datetime"), [])).toBe(reader);
    expect(wholeDayZone(ics, starting("at", "datetime"), into)).toBe(reader);
    expect(wholeDayZone(ics, starting("there", "datetime"), into)).toBe(
      "Pacific/Auckland",
    );
  });

  it("is not said where a day stays a day, nor of another file", () => {
    expect(wholeDayZone(ics, starting("new", "date"), [])).toBeUndefined();
    expect(
      wholeDayZone(ics, starting("day", "datetime"), into),
    ).toBeUndefined();
    expect(wholeDayZone(ics, starting("", "datetime"), into)).toBeUndefined();
    expect(
      wholeDayZone({ format: "csv" }, starting("new", "datetime"), []),
    ).toBeUndefined();
  });
});
