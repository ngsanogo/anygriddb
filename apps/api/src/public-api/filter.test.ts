import { describe, expect, it } from "vitest";
import type { EngineCatalog, EngineTable } from "@tableurdb/core";
import { AppError } from "@tableurdb/core";
import { readFilter } from "./filter.js";

function engine(hidden: boolean): EngineCatalog {
  const table: EngineTable = {
    id: "t",
    storage: "native",
    physicalName: "t_x",
    columns: [
      {
        id: "c",
        name: "salary",
        label: "Salary",
        fieldType: "number",
        config: {},
      },
    ],
  };
  return {
    table,
    tables: new Map([[table.id, table]]),
    readable: () => true,
    access: {
      hidden: () => hidden,
      readOnly: () => false,
      rowFilter: () => undefined,
    },
  };
}

const raw = JSON.stringify({
  conjunction: "and",
  conditions: [{ column: "salary", op: "is", value: "nope" }],
});

describe("a filter the API refuses", () => {
  it("names the kind of a field the reader sees", () => {
    expect(() => readFilter(engine(false), raw, undefined)).toThrow(
      expect.objectContaining({
        code: "invalid_filter",
        detail: expect.stringContaining("kind number") as string,
      }),
    );
  });

  it("does not name the kind of a field a rule hides", () => {
    try {
      readFilter(engine(true), raw, undefined);
      throw new Error("accepted");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("invalid_filter");
      expect((error as AppError).detail ?? "").not.toContain("kind number");
    }
  });
});
