import { describe, expect, it } from "vitest";
import { sortRows } from "./sort-rows";

const rows = [
  { id: "b", name: "Beryl", n: 2, note: null },
  { id: "a", name: "ada", n: 10, note: "" },
  { id: "c", name: "Ada", n: null, note: "kept" },
];

describe("sorting rows already on the page", () => {
  it("ignores case, and keeps equals in id order", () => {
    expect(
      sortRows(
        rows,
        { key: "name", dir: "asc" },
        (row) => row.name,
        (row) => row.id,
      ).map((row) => row.id),
    ).toEqual(["a", "c", "b"]);
  });

  it("puts empty values last in both directions", () => {
    const byNote = (dir: "asc" | "desc") =>
      sortRows(
        rows,
        { key: "note", dir },
        (row) => row.note,
        (row) => row.id,
      ).map((row) => row.id);
    expect(byNote("asc")).toEqual(["c", "a", "b"]);
    expect(byNote("desc")).toEqual(["c", "a", "b"]);
  });

  it("orders numbers, not their digits", () => {
    expect(
      sortRows(
        rows,
        { key: "n", dir: "asc" },
        (row) => row.n,
        (row) => row.id,
      ).map((row) => row.id),
    ).toEqual(["b", "a", "c"]);
  });

  type Row = { id: string; [key: string]: string | number | boolean | null };
  const ids = (list: readonly Row[], key: string, dir: "asc" | "desc" | null) =>
    sortRows(
      list,
      dir ? { key, dir } : null,
      (row, asked) => row[asked],
      (row) => row.id,
    ).map((row) => row.id);

  it("turns every order around when it descends, but empties and ties", () => {
    const list: Row[] = [
      { id: "a", n: 2, word: "pear" },
      { id: "b", n: 10, word: "apple" },
      { id: "c", n: 2, word: "fig" },
      { id: "d", n: null, word: "" },
      { id: "e", n: -3, word: "Fig" },
    ];
    expect(ids(list, "n", "asc")).toEqual(["e", "a", "c", "b", "d"]);
    // Equal values keep their ids' order, and an empty value stays last.
    expect(ids(list, "n", "desc")).toEqual(["b", "a", "c", "e", "d"]);
    expect(ids(list, "word", "asc")).toEqual(["b", "c", "e", "a", "d"]);
    expect(ids(list, "word", "desc")).toEqual(["a", "c", "e", "b", "d"]);
  });

  it("puts what is off before what is on", () => {
    const list: Row[] = [
      { id: "a", on: true },
      { id: "b", on: false },
      { id: "c", on: true },
    ];
    expect(ids(list, "on", "asc")).toEqual(["b", "a", "c"]);
    expect(ids(list, "on", "desc")).toEqual(["a", "c", "b"]);
  });

  it("keeps the rows as they came without a sort, in a list of its own", () => {
    const list: Row[] = [
      { id: "b", n: 1 },
      { id: "a", n: 2 },
    ];
    const kept = sortRows(
      list,
      null,
      () => null,
      (row) => row.id,
    );
    expect(kept.map((row) => row.id)).toEqual(["b", "a"]);
    expect(kept).not.toBe(list);
    // Two empty values: by id, whichever comes first.
    const blank: Row[] = [
      { id: "b", n: null },
      { id: "a", n: null },
    ];
    expect(ids(blank, "n", "asc")).toEqual(["a", "b"]);
    expect(ids([...blank].reverse(), "n", "desc")).toEqual(["a", "b"]);
  });

  it("orders numbers as numbers and words by the numbers in them, the list given untouched", () => {
    const list: Row[] = [
      { id: "c", n: -2, word: "Item 10" },
      { id: "b", n: 10.5, word: "Item 9" },
      { id: "a", n: -10, word: "item 9" },
      // No value at all is an empty one.
      { id: "d", word: "Item 1" },
    ];
    // As text, -10 would come after -2.
    expect(ids(list, "n", "asc")).toEqual(["a", "c", "b", "d"]);
    expect(ids(list, "n", "desc")).toEqual(["b", "c", "a", "d"]);
    // 9 before 10; two words equal but for their case keep their ids' order.
    expect(ids(list, "word", "asc")).toEqual(["d", "a", "b", "c"]);
    expect(list.map((row) => row.id)).toEqual(["c", "b", "a", "d"]);
  });
});
