import { describe, expect, it } from "vitest";
import type { CellColumn } from "./cell-values";
import {
  assertTemplateValues,
  createRowTemplateInputSchema,
  isTemplateField,
  templateOptionRenamed,
  templateValuesTaken,
} from "./row-template";

const field = (
  name: string,
  fieldType: CellColumn["fieldType"],
  config: CellColumn["config"] = {},
) => ({ name, fieldType, config });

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

describe("isTemplateField", () => {
  it("takes what a person types, not a file, a link or what is computed", () => {
    expect(COLUMNS.filter(isTemplateField).map((item) => item.name)).toEqual([
      "title",
      "effort",
      "done",
      "constructor",
    ]);
  });
});

describe("templateValuesTaken", () => {
  it("keeps what each field takes now, a box left unticked too", () => {
    expect(
      templateValuesTaken(COLUMNS, {
        title: "New",
        effort: "many",
        done: false,
        gone: "x",
        doc: ["key"],
        total: 3,
      }),
    ).toEqual({ title: "New", done: false });
  });

  it("reads no field the values do not name", () => {
    expect(templateValuesTaken(COLUMNS, {})).toEqual({});
  });
});

describe("templateOptionRenamed", () => {
  const renames = [
    { from: "To do", to: "Open" },
    { from: "Open", to: "New" },
  ];

  it("gives each option its own new name, though another had it", () => {
    expect(templateOptionRenamed("To do", renames)).toBe("Open");
    expect(templateOptionRenamed("Open", renames)).toBe("New");
    expect(templateOptionRenamed("Done", renames)).toBe("Done");
  });

  it("keeps two that become one once, where the first was", () => {
    expect(
      templateOptionRenamed(
        ["To do", "Done", "Open"],
        [{ from: "To do", to: "Open" }],
      ),
    ).toEqual(["Open", "Done"]);
  });

  it("touches nothing that names no option", () => {
    expect(templateOptionRenamed(3, renames)).toBe(3);
    expect(templateOptionRenamed(null, renames)).toBe(null);
  });
});

describe("assertTemplateValues", () => {
  it("leaves out blank values", () => {
    expect(
      assertTemplateValues(COLUMNS, { title: "  ", effort: null, done: true }),
    ).toEqual({ done: true });
  });

  it.each([
    [{ effort: "many" }, "invalid_cell"],
    [{ doc: ["key"] }, "invalid_attachment"],
    [{ total: 3 }, "formula_column_is_computed"],
    [{ client: "x" }, "invalid_relation"],
    [{ gone: "x" }, "unknown_column"],
  ])("refuses %j", (values, code) => {
    expect(() => assertTemplateValues(COLUMNS, values)).toThrow(
      expect.objectContaining({ code }),
    );
  });
});

describe("createRowTemplateInputSchema", () => {
  it("asks for a name", () => {
    const input = {
      tableId: "7f9b1c52-7f43-4f0e-9d0b-0d7f1c6f7a11",
      values: {},
    };
    expect(
      createRowTemplateInputSchema.safeParse({ ...input, name: "Bug" }).success,
    ).toBe(true);
    expect(
      createRowTemplateInputSchema.safeParse({ ...input, name: " " }).success,
    ).toBe(false);
  });
});
