import { describe, expect, it } from "vitest";
import { assertCellValue } from "./cell-values";
import {
  type ApiField,
  apiValueExample,
  apiValueNote,
  apiReadSchema,
  apiWriteSchema,
  takesApiWrites,
} from "./field-api";
import { FIELD_TYPES, isWritableType } from "./field-types";

const OPTIONS = ["Open", "Done"];

/** Ids a reader fills in: the guide names them, it cannot make one up. */
const PLACEHOLDER = /^<.+>$/;

describe("the API's description of a field's value", () => {
  it("holds an instant to the zones the cell check keeps", () => {
    const field = { fieldType: "datetime", kind: "text" } as const;
    const pattern = new RegExp(String(apiWriteSchema(field).pattern));
    expect(pattern.test("2026-12-06T00:00:00+15:59")).toBe(true);
    expect(pattern.test("2026-12-06T00:00:00+16:00")).toBe(false);
    // From the start of the text: some clients look for a match there alone.
    expect(pattern.source).toMatch(/^\^/);
    expect(apiReadSchema(field)).toEqual({
      type: "string",
      format: "date-time",
    });
    expect(apiValueNote("datetime")).toMatch(/15:59/);
  });

  it("shows, for every field a client writes, a value the cell check keeps", () => {
    for (const fieldType of FIELD_TYPES.filter((type) =>
      takesApiWrites({ fieldType: type }),
    )) {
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

  it("takes a link of a client's table where its key is held, and there only", () => {
    const link = (direction: string, external: boolean) =>
      takesApiWrites({
        fieldType: "relation_one_to_many",
        relation: { kind: "one_to_many", direction },
        external,
      });
    expect(link("forward", true)).toBe(true);
    expect(link("inverse", true)).toBe(false);
    expect(link("inverse", false)).toBe(true);
    expect(takesApiWrites({ fieldType: "text", external: true })).toBe(true);
    expect(takesApiWrites({ fieldType: "formula" })).toBe(false);
  });

  it("shows nothing to write for a field nobody writes", () => {
    for (const fieldType of FIELD_TYPES.filter(
      (type) => !takesApiWrites({ fieldType: type }),
    )) {
      expect(
        apiValueExample({ fieldType, kind: "text" }, "Some text"),
        fieldType,
      ).toBeUndefined();
    }
  });

  it("gives an exact number as decimal text, its example matching its schema", () => {
    const field = { fieldType: "number", kind: "number" } as const;
    const schema = apiWriteSchema(field);
    const example = apiValueExample(field, "Some text");
    expect(schema).toMatchObject({ type: "string", format: "decimal" });
    expect(typeof example).toBe("string");
    expect(String(example)).toMatch(new RegExp(String(schema.pattern)));
    expect(apiValueNote("number")).toMatch(/as a string/);
    expect(apiValueNote("text")).toBeUndefined();
  });

  it("describes a field of several values by the values it holds", () => {
    const list = (items: unknown) => ({ type: "array", items });
    const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
    const text = { type: "string" };
    const uuid = { type: "string", format: "uuid" };
    const of = (fieldType: ApiField["fieldType"], more = {}) => {
      const field = { fieldType, kind: "array", ...more } as const;
      return [apiReadSchema(field), apiWriteSchema(field)];
    };
    // A read is not held to the options of the day the document was read.
    expect(of("multi_select", { options: OPTIONS })).toEqual([
      list(text),
      list({ type: "string", enum: OPTIONS }),
    ]);
    expect(of("multi_select")).toEqual([list(text), list(text)]);
    expect(of("user")).toEqual([list(uuid), list(uuid)]);
    // Read with their names, written by their keys alone.
    expect(of("attachment")).toEqual([list(ref("Attachment")), list(text)]);
    for (const link of [
      "relation_one_to_many",
      "relation_many_to_many",
    ] as const) {
      expect(of(link)).toEqual([list(ref("Link")), list(uuid)]);
      // A client's rows are named by their key, which is no UUID.
      expect(of(link, { external: true })).toEqual([
        list(ref("ClientLink")),
        list(text),
      ]);
    }
    expect(of("lookup")[0]).toEqual(list({}));
  });

  it("names the format of a text a write takes, and of no other", () => {
    const formats = Object.fromEntries(
      (["date", "email", "url", "text", "phone", "json"] as const).map(
        (fieldType) => [fieldType, apiWriteSchema({ fieldType, kind: "text" })],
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
    // What a text held before its field became an address is read as it is.
    expect(apiReadSchema({ fieldType: "email", kind: "text" })).toEqual(plain);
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
    expect(apiReadSchema({ fieldType: "formula", kind: "number" })).toEqual(
      apiReadSchema({ fieldType: "number", kind: "number" }),
    );
    expect(apiReadSchema({ fieldType: "rollup", kind: "boolean" })).toEqual({
      type: "boolean",
    });
    expect(apiReadSchema({ fieldType: "lookup", kind: "array" })).toEqual({
      type: "array",
      items: {},
    });
  });

  it("offers a list's options, and its first when none is chosen", () => {
    expect(
      apiWriteSchema({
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
