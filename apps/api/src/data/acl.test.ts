import { describe, expect, it } from "vitest";
import {
  hidesKeyColumn,
  keyColumnNames,
  readerAccess,
  type Reader,
} from "./acl.js";

const reader: Reader = {
  userId: "00000000-0000-4000-8000-000000000001",
  bindings: [
    {
      role: "viewer",
      scope: "table",
      scopeId: "t",
      fields: { salary: "hide", code: "hide" },
    },
  ],
};

describe("a client's key under a field rule", () => {
  const keys = keyColumnNames(
    [{ id: "t", externalKey: ["code"] }],
    [
      { tableId: "t", name: "code", physicalName: "code" },
      { tableId: "t", name: "salary", physicalName: "pay" },
    ],
  );

  it("keeps the key visible and the other field hidden", () => {
    const access = readerAccess(reader, [{ id: "t", baseId: "b" }], keys);
    expect(access?.hidden("t", "code")).toBe(false);
    expect(access?.readOnly("t", "code")).toBe(true);
    expect(access?.shownOn?.("t", "code")).toBeUndefined();
    expect(access?.hidden("t", "salary")).toBe(true);
  });

  it("hides the key when nothing says it is one", () => {
    const access = readerAccess(reader, [{ id: "t", baseId: "b" }]);
    expect(access?.hidden("t", "code")).toBe(true);
  });

  it("refuses a rule that hides the key, and keeps one that shows it", () => {
    const names = keys.get("t") ?? new Set<string>();
    expect(hidesKeyColumn([{ column: "salary", access: "hide" }], names)).toBe(
      true,
    );
    expect(
      hidesKeyColumn(
        [
          { column: "code", access: "read" },
          { column: "salary", access: "hide" },
        ],
        names,
      ),
    ).toBe(false);
    expect(
      hidesKeyColumn(
        [{ column: "code", access: "read", rows: { conjunction: "and" } }],
        names,
      ),
    ).toBe(true);
    expect(hidesKeyColumn([], names)).toBe(false);
  });
});
