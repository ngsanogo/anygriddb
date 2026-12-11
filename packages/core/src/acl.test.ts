import { describe, expect, it } from "vitest";
import {
  aclSubjectOf,
  clearTableAclInputSchema,
  columnAclEntrySchema,
  getTableAclInputSchema,
  setTableAclInputSchema,
  viewAsInputSchema,
} from "./acl";

const tableId = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000002";
const groupId = "00000000-0000-4000-8000-000000000003";

describe("table rules input", () => {
  it("accepts field access and a row rule", () => {
    const parsed = setTableAclInputSchema.parse({
      tableId,
      userId,
      rowFilter: {
        conjunction: "and",
        conditions: [{ column: "owner", op: "is", value: "me" }],
      },
      columns: [
        { column: "name", access: "write" },
        { column: "salary", access: "hide" },
        { column: "team", access: "read" },
      ],
    });
    expect(parsed.columns).toHaveLength(3);
  });

  it("refuses an unknown access, a bad field name, and extra keys", () => {
    for (const input of [
      {
        tableId,
        userId,
        rowFilter: null,
        columns: [{ column: "a", access: "all" }],
      },
      {
        tableId,
        userId,
        rowFilter: null,
        columns: [{ column: "A b", access: "read" }],
      },
      { tableId, userId, rowFilter: null, columns: [], extra: true },
    ]) {
      expect(setTableAclInputSchema.safeParse(input).success).toBe(false);
    }
  });

  it("shows a field on some rows only at an access that shows it", () => {
    const some = {
      conjunction: "and",
      conditions: [{ column: "ward", op: "is", value: "north" }],
    };
    const rule = (access: string) => ({
      tableId,
      userId,
      rowFilter: null,
      columns: [{ column: "salary", access, rows: some }],
    });
    for (const access of ["read", "write"]) {
      expect(setTableAclInputSchema.safeParse(rule(access)).success).toBe(true);
    }
    // A field hidden on some rows is not a rule: hidden is hidden on all.
    const hidden = setTableAclInputSchema.safeParse(rule("hide"));
    expect(hidden.success).toBe(false);
    expect(hidden.error?.issues).toContainEqual(
      expect.objectContaining({
        message: "A hidden field holds on no row",
      }),
    );
  });

  it("takes a group in place of a person", () => {
    const parsed = setTableAclInputSchema.parse({
      tableId,
      groupId,
      rowFilter: null,
      columns: [{ column: "salary", access: "hide" }],
    });
    expect(aclSubjectOf(parsed)).toEqual({ groupId });
    expect(
      aclSubjectOf(clearTableAclInputSchema.parse({ tableId, userId })),
    ).toEqual({ userId });
  });

  it("refuses a rule about both a person and a group, or about nobody", () => {
    const rule = { tableId, rowFilter: null, columns: [] };
    for (const input of [{ ...rule, userId, groupId }, rule]) {
      expect(setTableAclInputSchema.safeParse(input).success).toBe(false);
    }
    expect(
      clearTableAclInputSchema.safeParse({ tableId, userId, groupId }).success,
    ).toBe(false);
    expect(clearTableAclInputSchema.safeParse({ tableId }).success).toBe(false);
  });
});

describe("a table's rules, each input's edges", () => {
  it("says a hidden field's rows are what is wrong", () => {
    const parsed = columnAclEntrySchema.safeParse({
      column: "notes",
      access: "hide",
      rows: { conjunction: "and", conditions: [] },
    });
    expect(parsed.error?.issues.map((issue) => issue.path)).toEqual([["rows"]]);
  });

  it("reads a table's rules by its id alone", () => {
    expect(getTableAclInputSchema.parse({ tableId })).toEqual({ tableId });
    expect(getTableAclInputSchema.safeParse({ tableId: "t" }).success).toBe(
      false,
    );
  });

  it("clears a group's rule as it clears a person's", () => {
    expect(clearTableAclInputSchema.parse({ tableId, groupId })).toEqual({
      tableId,
      groupId,
    });
    expect(
      clearTableAclInputSchema.safeParse({ tableId, groupId: "g" }).success,
    ).toBe(false);
  });

  it("shows a table as one person sees it, 1 to 50 rows, 10 unless asked", () => {
    expect(viewAsInputSchema.parse({ tableId, userId })).toEqual({
      tableId,
      userId,
      limit: 10,
    });
    for (const limit of [1, 50]) {
      expect(
        viewAsInputSchema.safeParse({ tableId, userId, limit }).success,
      ).toBe(true);
    }
    for (const limit of [0, 51, 2.5]) {
      expect(
        viewAsInputSchema.safeParse({ tableId, userId, limit }).success,
        String(limit),
      ).toBe(false);
    }
    expect(viewAsInputSchema.safeParse({ tableId }).success).toBe(false);
  });
});
