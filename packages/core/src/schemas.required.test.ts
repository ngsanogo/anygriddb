import { describe, expect, it } from "vitest";
import { AppError } from "./errors";
import { canBeRequired } from "./field-types";
import {
  assertRequiredRelations,
  assertRequiredValues,
  isBlankCell,
} from "./schemas";

const columns = [
  { name: "title", label: "Title", required: true },
  { name: "notes", label: "Notes", required: false },
];

function refusal(run: () => void): AppError | undefined {
  try {
    run();
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  return undefined;
}

describe("assertRequiredValues", () => {
  it("accepts a new row that fills every required field", () => {
    expect(() =>
      assertRequiredValues(columns, [{ title: "Pay rent" }], "insert"),
    ).not.toThrow();
  });

  it("refuses a new row that leaves one empty, naming the field", () => {
    for (const values of [{}, { title: "" }, { title: "  " }, { title: [] }]) {
      const error = refusal(() =>
        assertRequiredValues(columns, [values], "insert"),
      );
      expect(error?.code).toBe("value_required");
      expect(error?.detail).toBe("Title");
    }
  });

  it("lets a change leave a required field it does not touch", () => {
    expect(() =>
      assertRequiredValues(columns, [{ notes: "" }], "update"),
    ).not.toThrow();
  });

  it("refuses a change that empties a required field", () => {
    expect(
      refusal(() => assertRequiredValues(columns, [{ title: null }], "update"))
        ?.code,
    ).toBe("value_required");
  });

  it("asks the values for a field, whatever its name", () => {
    const maker = [
      { name: "constructor", label: "Constructor", required: true },
    ];
    expect(
      refusal(() => assertRequiredValues(maker, [{ title: "Car" }], "insert"))
        ?.detail,
    ).toBe("Constructor");
    expect(() =>
      assertRequiredValues(maker, [{ title: "Car" }], "update"),
    ).not.toThrow();
    expect(() =>
      assertRequiredValues(maker, [{ constructor: "Lotus" }], "insert"),
    ).not.toThrow();
  });

  it("asks nothing of a table without required fields", () => {
    expect(() =>
      assertRequiredValues(
        [{ name: "title", label: "Title", required: false }],
        [{}],
        "insert",
      ),
    ).not.toThrow();
  });
});

describe("isBlankCell", () => {
  it("counts zero and false as values", () => {
    expect(isBlankCell(0)).toBe(false);
    expect(isBlankCell(false)).toBe(false);
    expect(isBlankCell(["a"])).toBe(false);
    expect(isBlankCell(undefined)).toBe(true);
  });
});

const link = [{ name: "customer", label: "Customer", required: true }];

describe("assertRequiredRelations", () => {
  it("accepts a new row whose link names a row, as a value or a write", () => {
    expect(() =>
      assertRequiredRelations(
        link,
        [{ values: {}, links: [{ column: "customer", targetIds: ["a"] }] }],
        "insert",
      ),
    ).not.toThrow();
    expect(() =>
      assertRequiredRelations(
        link,
        [{ values: { customer: "a" }, links: [] }],
        "insert",
      ),
    ).not.toThrow();
    expect(() =>
      assertRequiredRelations(
        link,
        [{ values: {}, links: [{ column: "customer", add: ["a"] }] }],
        "insert",
      ),
    ).not.toThrow();
  });

  it("refuses a new row with no link, and a change that clears the list", () => {
    expect(
      refusal(() => assertRequiredRelations(link, [{ values: {} }], "insert"))
        ?.code,
    ).toBe("value_required");
    expect(
      refusal(() =>
        assertRequiredRelations(
          link,
          [{ values: {}, links: [{ column: "customer", targetIds: [] }] }],
          "insert",
        ),
      )?.detail,
    ).toBe("Customer");
    expect(
      refusal(() =>
        assertRequiredRelations(
          link,
          [{ values: {}, links: [{ column: "customer", targetIds: [] }] }],
          "update",
        ),
      )?.code,
    ).toBe("value_required");
    expect(() =>
      assertRequiredRelations(
        link,
        [{ values: {}, links: [{ column: "customer", add: ["b"] }] }],
        "update",
      ),
    ).not.toThrow();
  });
});

describe("canBeRequired", () => {
  it("offers it to typed and chosen values only", () => {
    expect(canBeRequired("text")).toBe(true);
    expect(canBeRequired("single_select")).toBe(true);
    expect(canBeRequired("date")).toBe(true);
    expect(canBeRequired("boolean")).toBe(false);
    expect(canBeRequired("attachment")).toBe(true);
    expect(canBeRequired("user")).toBe(true);
    expect(canBeRequired("formula")).toBe(false);
    expect(canBeRequired("relation_one_to_many")).toBe(true);
    expect(canBeRequired("relation_many_to_many")).toBe(true);
  });
});
