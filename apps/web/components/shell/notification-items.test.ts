import { describe, expect, it } from "vitest";
import { noticeRow } from "./notification-items";

describe("the row a notice opens", () => {
  it("is opened on its proposals, for a notice of one made or answered", () => {
    expect(noticeRow({ kind: "proposal", rowId: "r1" })).toEqual({
      row: "r1",
      on: "proposals",
    });
  });

  it("is opened as it is for any other notice, and names no tab without a row", () => {
    expect(noticeRow({ kind: "mention", rowId: "r1" })).toEqual({ row: "r1" });
    expect(noticeRow({ kind: "proposal", rowId: null })).toEqual({
      row: undefined,
    });
    expect(noticeRow({ kind: "automation" })).toEqual({ row: undefined });
  });
});
