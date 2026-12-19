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
  workspaceRole: "member",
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
        role: "member",
        bases: [base("a", "w1", "North"), base("c", "w1", "North")],
      },
      {
        id: "w2",
        name: "South",
        role: "member",
        bases: [base("b", "w2", "South")],
      },
    ]);
  });

  it("keeps a workspace with no name unnamed, for the screen to say", () => {
    expect(workspaceGroups([base("a", "w1", null)])).toEqual([
      { id: "w1", name: null, role: "member", bases: [base("a", "w1", null)] },
    ]);
  });

  it("returns nothing for no bases", () => {
    expect(workspaceGroups([])).toEqual([]);
  });

  it("adds the workspaces the person owns that hold no base of theirs", () => {
    expect(
      workspaceGroups(
        [base("a", "w2", "South")],
        [
          { id: "w1", name: "New", role: "owner" },
          { id: "w2", name: "South", role: "owner" },
          { id: "w3", name: "Theirs", role: "member" },
        ],
      ),
    ).toEqual([
      {
        id: "w2",
        name: "South",
        role: "member",
        bases: [base("a", "w2", "South")],
      },
      { id: "w1", name: "New", role: "owner", bases: [] },
    ]);
  });
});
