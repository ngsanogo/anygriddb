import { describe, expect, it } from "vitest";
import type { CatalogColumn } from "../../lib/types";
import { newRowFields } from "./new-row-dialog";

function column(name: string, more: Record<string, unknown>): CatalogColumn {
  return {
    name,
    label: name,
    fieldType: "text",
    insertable: true,
    error: null,
    ...more,
  } as unknown as CatalogColumn;
}

const must = column("must", {});
const person = column("who", { fieldType: "user" });
const file = column("doc", { fieldType: "attachment" });
const link = column("lnk", {
  fieldType: "relation_one_to_many",
  relation: { kind: "one_to_many", direction: "forward" },
});
const back = column("back", {
  fieldType: "relation_one_to_many",
  relation: { kind: "one_to_many", direction: "backward" },
});
const total = column("total", { fieldType: "formula" });

describe("newRowFields", () => {
  it("offers a person, a file, and a link, and not a formula", () => {
    expect(
      newRowFields([must, person, file, link, back, total], false).map(
        (item) => item.name,
      ),
    ).toEqual(["must", "who", "doc", "lnk", "back"]);
  });
});
