import { describe, expect, it } from "vitest";
import { type RoleDraft, roleTyped } from "./role-draft";

const opened: RoleDraft = {
  id: "r1",
  name: "Reader",
  permissions: ["rows.read", "data.export"],
};

describe("roleTyped", () => {
  it("holds nothing of a role left as it was, its ticks in another order", () => {
    expect(roleTyped(opened, { ...opened, name: "Reader " })).toBe(false);
    expect(
      roleTyped(opened, {
        ...opened,
        permissions: ["data.export", "rows.read"],
      }),
    ).toBe(false);
  });

  it("holds a name typed, a permission ticked, and one put for another", () => {
    expect(roleTyped(opened, { ...opened, name: "Clerk" })).toBe(true);
    expect(roleTyped(opened, { ...opened, permissions: ["rows.read"] })).toBe(
      true,
    );
    expect(
      roleTyped(opened, {
        ...opened,
        permissions: ["rows.read", "rows.write"],
      }),
    ).toBe(true);
  });
});
