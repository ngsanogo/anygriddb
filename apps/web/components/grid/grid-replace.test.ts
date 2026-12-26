import { describe, expect, it } from "vitest";
import type { CatalogColumn, RowItem } from "../../lib/types";
import {
  excerpt,
  isReplaceable,
  planReplace,
  type Replacement,
} from "./grid-replace";

const field = (name: string, fieldType: string, more: object = {}) =>
  ({
    name,
    label: name,
    fieldType,
    access: "write",
    config: {},
    ...more,
  }) as unknown as CatalogColumn;

const name = field("name", "text");
const mail = field("mail", "email");
const state = field("state", "single_select", {
  config: { options: [{ name: "To do" }, { name: "Done" }] },
});
const amount = field("amount", "number");
const shown = field("shown", "text", { access: "read" });

const row = (id: string, values: object) =>
  ({ id, ...values }) as unknown as RowItem;

const plan = (
  rows: RowItem[],
  given: Partial<Replacement>,
  columns: CatalogColumn[] = [name],
) =>
  planReplace({
    rows,
    columns,
    replacement: {
      find: "",
      replace: "",
      matchCase: false,
      wholeCell: false,
      ...given,
    },
    states: [],
    reading: { timeZone: "UTC" },
  });

const written = (...given: Parameters<typeof plan>) =>
  plan(...given).updates.map(({ values }) => values);

describe("isReplaceable", () => {
  it("takes the text fields a reader may write, and no other", () => {
    expect([name, mail, state].every(isReplaceable)).toBe(true);
    expect([amount, shown].some(isReplaceable)).toBe(false);
  });
});

describe("planReplace", () => {
  it("replaces every place in a cell, whatever the case, and leaves the rest", () => {
    const rows = [
      row("r1", { name: "Paris, paris" }),
      row("r2", { name: "Lyon" }),
      row("r3", { name: null }),
    ];
    const found = plan(rows, { find: "PARIS", replace: "Lille" });
    expect(found.updates).toEqual([
      {
        rowId: "r1",
        values: { name: "Lille, Lille" },
        seen: { name: "Paris, paris" },
      },
    ]);
    expect(found.changes).toEqual([
      { column: name, before: "Paris, paris", after: "Lille, Lille", at: 0 },
    ]);
  });

  it("keeps to the case, and to the whole cell, when asked", () => {
    const rows = [
      row("r1", { name: "Paris" }),
      row("r2", { name: "paris" }),
      row("r3", { name: "Paris 12" }),
    ];
    const ids = (given: Partial<Replacement>) =>
      plan(rows, { find: "Paris", replace: "x", ...given }).updates.map(
        ({ rowId }) => rowId,
      );
    expect(ids({ matchCase: true })).toEqual(["r1", "r3"]);
    expect(ids({ wholeCell: true })).toEqual(["r1", "r2"]);
    expect(ids({ matchCase: true, wholeCell: true })).toEqual(["r1"]);
  });

  it("counts what a field that can only be read holds, and leaves it", () => {
    const rows = [row("r1", { name: "Paris", shown: "Paris" })];
    expect(
      plan(rows, { find: "Paris", replace: "Lille" }, [name, shown]),
    ).toMatchObject({
      updates: [{ rowId: "r1", values: { name: "Lille" } }],
      locked: 1,
    });
    expect(
      plan([row("r1", { amount: "12" })], { find: "12" }, [amount]),
    ).toMatchObject({ updates: [], locked: 0 });
  });

  it("takes both texts as they are typed, never as a pattern", () => {
    const signs = String.raw`a.*+?^$ {1}(2)|[3]\/-b`;
    expect(
      written([row("r1", { name: `<${signs}>` })], {
        find: signs,
        replace: "$&$1$$",
      }),
    ).toEqual([{ name: "<$&$1$$>" }]);
    expect(written([row("r1", { name: "abc" })], { find: "." })).toEqual([]);
  });

  it("writes nothing for no text, or one that changes nothing", () => {
    const rows = [row("r1", { name: "same" })];
    expect(plan(rows, { find: "", replace: "x" }).updates).toEqual([]);
    expect(plan(rows, { find: "same", replace: "same" }).updates).toEqual([]);
  });

  it("empties a cell, but not one of a required field", () => {
    const rows = [row("r1", { name: "gone" })];
    expect(written(rows, { find: "gone" })).toEqual([{ name: null }]);
    const required = field("name", "text", { required: true });
    expect(plan(rows, { find: "gone" }, [required])).toMatchObject({
      updates: [],
      refused: 1,
    });
  });

  it("leaves a cell whose field would not take the text, and counts it", () => {
    const rows = [
      row("r1", { mail: "ada@old.example", state: "To do" }),
      row("r2", { mail: "bob@old.example", state: "Done" }),
    ];
    expect(
      written(rows, { find: "old.example", replace: "new.example" }, [mail]),
    ).toEqual([{ mail: "ada@new.example" }, { mail: "bob@new.example" }]);
    expect(plan(rows, { find: "@", replace: " at " }, [mail])).toMatchObject({
      updates: [],
      changes: [],
      refused: 2,
    });
    expect(written(rows, { find: "To do", replace: "Done" }, [state])).toEqual([
      { state: "Done" },
    ]);
    expect(
      plan(rows, { find: "To do", replace: "Later" }, [state]),
    ).toMatchObject({ updates: [], refused: 1 });
  });

  it("leaves a locked row, and counts its cells", () => {
    const rows = [
      row("r1", { name: "Paris", tableurdb_status: "locked" }),
      row("r2", { name: "Paris", tableurdb_status: "draft" }),
    ];
    const found = plan(rows, { find: "Paris", replace: "Lille" });
    expect(found.updates.map(({ rowId }) => rowId)).toEqual(["r2"]);
    expect(found.locked).toBe(1);
  });
});

describe("excerpt", () => {
  it("shows a short text whole, and a long one around what is found", () => {
    expect(excerpt("a\nshort  text", 2)).toBe("a short text");
    const long = `${"x".repeat(50)}here${"y".repeat(80)}`;
    expect(excerpt(long, 50)).toBe(`…${"x".repeat(16)}here${"y".repeat(40)}…`);
  });
});
