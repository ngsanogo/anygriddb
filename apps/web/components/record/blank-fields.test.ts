import { ROW_HIDDEN } from "@tableurdb/core";
import { describe, expect, it } from "vitest";
import type { CatalogColumn, RowItem } from "../../lib/types";
import { blankFields } from "./blank-fields";

const columns = ["capacity", "room", "tags", "open"].map((name) => ({
  name,
  label: name.toUpperCase(),
})) as unknown as CatalogColumn[];
const row = (values: object) => ({ id: "r1", ...values }) as RowItem;
const blank = (values: object, ...requireFields: string[]) =>
  blankFields(row(values), { requireFields }, columns);

describe("blankFields", () => {
  it("names the fields a step asks for that hold nothing, in its order", () => {
    expect(
      blank(
        { capacity: null, room: " ", tags: [], open: false },
        "tags",
        "room",
        "capacity",
        "open",
      ),
    ).toEqual(["TAGS", "ROOM", "CAPACITY"]);
    expect(blank({ capacity: 0, room: "A" }, "capacity", "room")).toEqual([]);
  });

  it("leaves to the server what the page does not know", () => {
    // Read without the field, not shown on this row, or a field gone since.
    expect(blank({}, "capacity")).toEqual([]);
    expect(
      blank(
        { capacity: null, [ROW_HIDDEN]: { capacity: "hidden" } },
        "capacity",
      ),
    ).toEqual([]);
    expect(blank({ gone: null }, "gone")).toEqual([]);
  });
});
