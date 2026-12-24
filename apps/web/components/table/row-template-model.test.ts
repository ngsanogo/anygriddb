import { describe, expect, it } from "vitest";
import type { CatalogColumn, RowItem } from "../../lib/types";
import {
  templateFields,
  templateOfRow,
  valuesOfTemplate,
} from "./row-template-model";

function column(name: string, fieldType: string, more = {}): CatalogColumn {
  return {
    name,
    label: name,
    fieldType,
    config: {},
    insertable: true,
    error: null,
    ...more,
  } as unknown as CatalogColumn;
}

const COLUMNS = [
  column("title", "text"),
  column("done", "boolean"),
  column("doc", "attachment"),
  column("total", "formula"),
  column("read_only", "text", { insertable: false }),
  column("code", "text", { isUnique: true }),
];

describe("templateFields", () => {
  it("asks what a person fills, not a file, what is computed or unique", () => {
    expect(templateFields(COLUMNS).map((item) => item.name)).toEqual([
      "title",
      "done",
    ]);
  });
});

describe("templateOfRow", () => {
  it("keeps what the row holds in those fields, and nothing empty", () => {
    const row = {
      id: "a",
      title: "",
      done: false,
      doc: ["key"],
      total: 3,
      code: "A-1",
    } as unknown as RowItem;
    expect(templateOfRow(row, COLUMNS)).toEqual({ done: false });
  });
});

describe("valuesOfTemplate", () => {
  it("leaves out a field its reader may not fill", () => {
    expect(
      valuesOfTemplate(
        { title: "New", read_only: "x", gone: 1, code: "A-1" },
        COLUMNS,
      ),
    ).toEqual({ title: "New" });
  });
});
