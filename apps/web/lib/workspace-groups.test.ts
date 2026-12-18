import { describe, expect, it } from "vitest";
import { workspaceGroups } from "./workspace-groups";

const base = (
  id: string,
  workspaceId: string,
  workspaceName: string | null,
) => ({
  id,
  workspaceId,
  workspaceName,
});

describe("workspaceGroups", () => {
  it("keeps bases of one workspace together, in the order they come", () => {
    expect(
      workspaceGroups([
        base("a", "w1", "North"),
        base("b", "w2", "South"),
        base("c", "w1", "North"),
      ]),
    ).toEqual([
      {
        id: "w1",
        name: "North",
        bases: [base("a", "w1", "North"), base("c", "w1", "North")],
      },
      { id: "w2", name: "South", bases: [base("b", "w2", "South")] },
    ]);
  });

  it("keeps a workspace with no name unnamed, for the screen to say", () => {
    expect(workspaceGroups([base("a", "w1", null)])).toEqual([
      { id: "w1", name: null, bases: [base("a", "w1", null)] },
    ]);
  });

  it("returns nothing for no bases", () => {
    expect(workspaceGroups([])).toEqual([]);
  });
});
