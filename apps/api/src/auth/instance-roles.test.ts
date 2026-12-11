import { INSTANCE_ROLES } from "@anygriddb/core";
import { describe, expect, it } from "vitest";
import { knownInstanceRoles } from "./instance-roles.js";

describe("the roles of Administration a row says", () => {
  it("keeps those this version knows, in the row's order", () => {
    expect(knownInstanceRoles([...INSTANCE_ROLES].reverse())).toEqual(
      [...INSTANCE_ROLES].reverse(),
    );
  });

  it("leaves out a role it does not know, and reads none as none", () => {
    expect(knownInstanceRoles(["a_role_to_come", "source_manager"])).toEqual([
      "source_manager",
    ]);
    expect(knownInstanceRoles(null)).toEqual([]);
    expect(knownInstanceRoles(undefined)).toEqual([]);
  });
});
