import { describe, expect, it } from "vitest";
import type { CatalogColumn } from "../../lib/types";
import { canDuplicate, writtenDate } from "./field-roles";

function field(name: string, fieldType: string, kind: string): CatalogColumn {
  return { name, fieldType, kind } as unknown as CatalogColumn;
}

const name = field("name", "text", "text");
const day = field("day", "date", "date");
const moment = field("moment", "datetime", "datetime");

describe("what a field can do for a view", () => {
  it("duplicates a formula on any table, a stored field where it is kept", () => {
    const formula = field("total", "formula", "number");
    expect(canDuplicate(formula, false)).toBe(true);
    expect(canDuplicate(name, true)).toBe(true);
    expect(canDuplicate(name, false)).toBe(false);
    expect(canDuplicate(field("made", "created_at", "datetime"), true)).toBe(
      false,
    );
  });
});

describe("writtenDate", () => {
  it("is a date the row holds, with whether it keeps a time", () => {
    expect(writtenDate(day)).toEqual({ name: "day", withTime: false });
    expect(writtenDate(moment)).toEqual({ name: "moment", withTime: true });
  });

  it("is not a date the table works out, nor no field at all", () => {
    expect(writtenDate(field("due", "formula", "date"))).toBeUndefined();
    expect(
      writtenDate(field("made", "created_at", "datetime")),
    ).toBeUndefined();
    expect(writtenDate(undefined)).toBeUndefined();
  });
});
