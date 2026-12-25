import { describe, expect, it } from "vitest";
import type { CatalogColumn, RowItem } from "../../lib/types";
import { proposalFields, proposedValues } from "./row-proposal-model";

const column = (name: string, fieldType: string, more: object = {}) =>
  ({
    name,
    label: name,
    fieldType,
    config: {},
    access: "read",
    ...more,
  }) as unknown as CatalogColumn;

const COLUMNS = [
  column("title", "text"),
  column("effort", "number"),
  column("done", "boolean"),
  column("who", "user"),
  column("doc", "attachment"),
  column("sum", "formula"),
  column("site", "relation_many_to_many"),
  column("made", "created_at"),
  column("broken", "text", { error: "gone" }),
];

describe("the fields a change may be proposed for", () => {
  it("are those a form can ask, written or not by their reader", () => {
    const row = { id: "r" } as unknown as RowItem;
    expect(proposalFields(COLUMNS, row).map(({ name }) => name)).toEqual([
      "title",
      "effort",
      "done",
      "who",
    ]);
  });

  it("leave out a field hidden on this row", () => {
    const row = {
      id: "r",
      tableurdb_hidden: { effort: "hidden" },
    } as unknown as RowItem;
    expect(proposalFields(COLUMNS, row).map(({ name }) => name)).toEqual([
      "title",
      "done",
      "who",
    ]);
  });
});

describe("what a filled form proposes", () => {
  const asked = COLUMNS.slice(0, 4);
  const opened = { title: "Pump", effort: "1", who: ["a"] };

  it("is each field whose answer changed, as its field writes it", () => {
    expect(
      proposedValues(
        asked,
        opened,
        { title: "Pump 2", effort: "1", who: ["a"], done: true },
        { title: "Pump 2", effort: 1, who: ["a"], done: true },
      ),
    ).toEqual({ title: "Pump 2", done: true });
  });

  it("is null for a field emptied, and nothing for one left blank", () => {
    expect(
      proposedValues(
        asked,
        opened,
        { title: "", effort: "1", who: [], done: false },
        { effort: 1 },
      ),
    ).toEqual({ title: null, who: null });
  });

  it("is nothing when nothing changed", () => {
    expect(proposedValues(asked, opened, { ...opened }, {})).toEqual({});
  });
});
