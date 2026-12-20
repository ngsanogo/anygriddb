import { describe, expect, it } from "vitest";
import { adminListSortSchema } from "./admin-lists";

describe("the sort of an Administration list", () => {
  it("takes a column of that list, and none", () => {
    const sessions = adminListSortSchema("sessions");
    expect(sessions.parse(undefined)).toBeUndefined();
    expect(sessions.parse({ key: "ends", dir: "desc" })).toEqual({
      key: "ends",
      dir: "desc",
    });
  });

  it("refuses another list's column, another way, and anything else", () => {
    const sessions = adminListSortSchema("sessions");
    for (const sort of [
      { key: "files", dir: "asc" },
      { key: "ends", dir: "up" },
      { key: "ends" },
      { key: "ends; drop table users", dir: "asc" },
      { key: "ends", dir: "asc", nulls: "first" },
    ]) {
      expect(sessions.safeParse(sort).success).toBe(false);
    }
  });
});
