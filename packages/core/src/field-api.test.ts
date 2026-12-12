import { describe, expect, it } from "vitest";
import { assertCellValue } from "./cell-values";
import {
  type ApiField,
  apiValueExample,
  apiValueNote,
  apiValueSchema,
  takesApiWrites,
} from "./field-api";
import { FIELD_TYPES, isWritableType } from "./field-types";

const OPTIONS = ["Open", "Done"];

/** Ids a reader fills in: the guide names them, it cannot make one up. */
const PLACEHOLDER = /^<.+>$/;

describe("the API's description of a field's value", () => {
  it("holds an instant to the zones the cell check keeps", () => {
    const schema = apiValueSchema({ fieldType: "datetime", kind: "text" });
    const pattern = new RegExp(String(schema.pattern));
    expect(pattern.test("2026-12-06T00:00:00+15:59")).toBe(true);
    expect(pattern.test("2026-12-06T00:00:00+16:00")).toBe(false);
    expect(apiValueNote("datetime")).toMatch(/15:59/);
  });

  it("shows, for every field a client writes, a value the cell check keeps", () => {
    for (const fieldType of FIELD_TYPES.filter(takesApiWrites)) {
      const example = apiValueExample(
        { fieldType, kind: "text", options: OPTIONS },
        "Some text",
      );
      expect(example, fieldType).not.toBeUndefined();
      const placeholder =
        Array.isArray(example) &&
        example.every((item) => PLACEHOLDER.test(String(item)));
      if (!isWritableType(fieldType) || placeholder) continue;
      expect(
        () =>
          assertCellValue(
            {
              fieldType,
              config: {
                options: OPTIONS.map((name) => ({ name, color: "gray" })),
              },
            },
            example,
          ),
        fieldType,
      ).not.toThrow();
    }
  });

  it("shows nothing to write for a field nobody writes", () => {
    for (const fieldType of FIELD_TYPES.filter(
      (type) => !takesApiWrites(type),
    )) {
      expect(
        apiValueExample({ fieldType, kind: "text" }, "Some text"),
        fieldType,
      ).toBeUndefined();
    }
  });

  it("gives an exact number as decimal text, its example matching its schema", () => {
    const field = { fieldType: "number", kind: "number" } as const;
    const schema = apiValueSchema(field);
    const example = apiValueExample(field, "Some text");
    expect(schema).toMatchObject({ type: "string", format: "decimal" });
    expect(typeof example).toBe("string");
    expect(String(example)).toMatch(new RegExp(String(schema.pattern)));
    expect(apiValueNote("number")).toMatch(/as a string/);
    expect(apiValueNote("text")).toBeUndefined();
  });

  it("describes a field of several values by the values it holds", () => {
    const list = (items: unknown) => ({ type: "array", items });
    const of = (fieldType: ApiField["fieldType"], more = {}) =>
      apiValueSchema({ fieldType, kind: "array", ...more });
    expect(of("multi_select", { options: OPTIONS })).toEqual(
      list({ type: "string", enum: OPTIONS }),
    );
    expect(of("multi_select")).toEqual(list({ type: "string" }));
    expect(of("user")).toEqual(list({ type: "string", format: "uuid" }));
    expect(of("attachment")).toEqual(
      list({
        oneOf: [
          { type: "string", description: "Attachment key (write)" },
          { $ref: "#/components/schemas/Attachment" },
        ],
      }),
    );
    for (const link of [
      "relation_one_to_many",
      "relation_many_to_many",
    ] as const) {
      expect(of(link)).toEqual(
        list({
          oneOf: [
            { type: "string", format: "uuid" },
            { $ref: "#/components/schemas/Link" },
          ],
        }),
      );
    }
    expect(of("lookup")).toEqual(list({}));
  });

  it("names the format of a text that has one, and of no other", () => {
    const formats = Object.fromEntries(
      (["date", "email", "url", "text", "phone", "json"] as const).map(
        (fieldType) => [fieldType, apiValueSchema({ fieldType, kind: "text" })],
      ),
    );
    const plain = { type: "string" };
    expect(formats).toEqual({
      date: { type: "string", format: "date" },
      email: { type: "string", format: "email" },
      url: { type: "string", format: "uri" },
      text: plain,
      phone: plain,
      json: plain,
    });
  });

  it("shows two options at most of a field that has many", () => {
    const options = ["One", "Two", "Three"];
    const example = (fieldType: "single_select" | "multi_select", more = {}) =>
      apiValueExample({ fieldType, kind: "array", ...more }, "");
    expect(example("multi_select", { options })).toEqual(["One", "Two"]);
    expect(example("single_select", { options })).toBe("One");
    expect(example("multi_select")).toEqual([]);
    expect(example("single_select")).toBe("Option");
  });

  it("types a computed field by what it reads as", () => {
    expect(apiValueSchema({ fieldType: "formula", kind: "number" })).toEqual(
      apiValueSchema({ fieldType: "number", kind: "number" }),
    );
    expect(apiValueSchema({ fieldType: "rollup", kind: "boolean" })).toEqual({
      type: "boolean",
    });
    expect(apiValueSchema({ fieldType: "lookup", kind: "array" })).toEqual({
      type: "array",
      items: {},
    });
  });

  it("offers a list's options, and its first when none is chosen", () => {
    expect(
      apiValueSchema({
        fieldType: "single_select",
        kind: "text",
        options: OPTIONS,
      }),
    ).toEqual({ type: "string", enum: OPTIONS });
    expect(
      apiValueExample({ fieldType: "single_select", kind: "text" }, "x"),
    ).toBe("Option");
    expect(
      apiValueExample(
        { fieldType: "multi_select", kind: "options", options: OPTIONS },
        "x",
      ),
    ).toEqual(OPTIONS);
  });
});
