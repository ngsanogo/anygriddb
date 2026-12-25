import { describe, expect, it } from "vitest";
import type { CellColumn } from "./cell-values";
import { canKeepValue, keptOptionRenamed } from "./kept-values";

const field = (name: string, fieldType: CellColumn["fieldType"]) => ({
  name,
  fieldType,
  config: {},
});

const COLUMNS = [
  field("title", "text"),
  field("effort", "number"),
  field("done", "boolean"),
  field("doc", "attachment"),
  field("total", "formula"),
  field("client", "relation_one_to_many"),
  // A field may be called what every object answers for.
  field("constructor", "text"),
];

describe("canKeepValue", () => {
  it("takes what a person types, not a file, a link or what is computed", () => {
    expect(COLUMNS.filter(canKeepValue).map((item) => item.name)).toEqual([
      "title",
      "effort",
      "done",
      "constructor",
    ]);
  });
});

describe("keptOptionRenamed", () => {
  const renames = [
    { from: "To do", to: "Open" },
    { from: "Open", to: "New" },
  ];

  it("gives each option its own new name, though another had it", () => {
    expect(keptOptionRenamed("To do", renames)).toBe("Open");
    expect(keptOptionRenamed("Open", renames)).toBe("New");
    expect(keptOptionRenamed("Done", renames)).toBe("Done");
  });

  it("keeps two that become one once, where the first was", () => {
    expect(
      keptOptionRenamed(
        ["To do", "Done", "Open"],
        [{ from: "To do", to: "Open" }],
      ),
    ).toEqual(["Open", "Done"]);
  });

  it("touches nothing that names no option", () => {
    expect(keptOptionRenamed(3, renames)).toBe(3);
    expect(keptOptionRenamed(null, renames)).toBe(null);
  });
});
