/**
 * Workspaces (ADR 0209): an upgrade's shape through the procedures, and
 * the walls. Membership does not open a base. A team does not cross
 * workspaces. A workspace keeps an owner, and keeps its bases.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withAudit } from "../data/audit-context.js";
import { bindRole } from "../data/members.js";
import { keepWorkspaceOwner } from "../data/workspaces.js";
import { type BaseWorld, baseWorld } from "./base-world.test-helpers.js";
import {
  errorCode,
  plainBrowsers,
  signUpProved,
  type TestBrowser,
} from "./caller.test-helpers.js";

const suffix = randomBytes(4).toString("hex");
const PASSWORD = "correct horse battery staple";

describe("workspaces", () => {
  let world: BaseWorld;
  let db: Database;
  let stranger: TestBrowser;

  beforeAll(async () => {
    world = await baseWorld(`workspaces_${suffix}`, "Library");
    db = world.db;
    stranger = plainBrowsers(() => db)();
    await signUpProved(stranger, db, {
      email: `stranger-${suffix}@example.org`,
      displayName: "Sam Stranger",
      password: PASSWORD,
    });
  }, 120_000);

  afterAll(async () => {
    await world.close();
  });

  it("puts a new base in the workspace its owner already has", async () => {
    const listed = await world.owner.call().catalog.workspaces();
    expect(listed).toHaveLength(1);
    const workspaceId = listed[0]?.id ?? "";
    expect(listed[0]?.role).toBe("owner");
    const second = await world.owner.call().catalog.createBase({
      name: "Annex",
    });
    const bases = await world.owner.call().catalog.list();
    const annex = bases.find((base) => base.id === second.id);
    expect(annex?.workspaceId).toBe(workspaceId);
    const page = await world.owner.call().catalog.workspace({ workspaceId });
    expect(page.bases.map((base) => base.name).sort()).toEqual([
      "Annex",
      "Library",
    ]);
    await world.owner.call().catalog.updateWorkspace({
      workspaceId,
      description: "The library",
    });
    await world.owner.call().catalog.setWorkspaceMember({
      workspaceId,
      userId: world.ownerId,
      role: "owner",
    });
  });

  it("refuses a stranger, a last owner, and a workspace that still has a base", async () => {
    const workspaceId =
      (await world.owner.call().catalog.workspaces())[0]?.id ?? "";
    expect(
      await errorCode(stranger.call().catalog.workspace({ workspaceId })),
    ).toBe("unknown_workspace");
    const ownerId = world.ownerId;
    expect(
      await errorCode(
        world.owner.call().catalog.removeWorkspaceMember({
          workspaceId,
          userId: ownerId,
        }),
      ),
    ).toBe("workspace_keeps_owner");
    expect(
      await errorCode(
        world.owner.call().catalog.deleteWorkspace({ workspaceId }),
      ),
    ).toBe("workspace_has_bases");
  });

  it("names no workspace it makes, and shows a member only what is theirs", async () => {
    const workspaceId =
      (await world.owner.call().catalog.workspaces())[0]?.id ?? "";
    const listed = await world.viewer.call().catalog.list();
    const library = listed.find((base) => base.id === world.baseId);
    expect(library?.workspaceId).toBe(workspaceId);
    expect(library?.workspaceName).toBeNull();
    expect(listed.some((base) => base.name === "Annex")).toBe(false);

    const asOwner = await world.owner.call().catalog.workspace({ workspaceId });
    expect(asOwner.name).toBeNull();
    expect(asOwner.members.map((member) => member.id)).toEqual(
      expect.arrayContaining([world.ownerId, world.viewerId]),
    );
    expect(asOwner.otherBases).toBe(0);

    // A role on one base: the viewer sees that base and themselves.
    const asViewer = await world.viewer.call().catalog.workspace({
      workspaceId,
    });
    expect(asViewer.bases.map((base) => base.id)).toEqual([world.baseId]);
    expect(asViewer.members.map((member) => member.id)).toEqual([
      world.viewerId,
    ]);
    expect(asViewer.otherBases).toBe(0);
    expect(asViewer.teams).toEqual([]);
    expect(JSON.stringify(asViewer)).not.toContain("Annex");
    expect(
      await errorCode(
        world.viewer.call().catalog.updateWorkspace({
          workspaceId,
          name: "Mine now",
        }),
      ),
    ).toBe("unknown_workspace");

    await world.owner.call().catalog.updateWorkspace({
      workspaceId,
      name: "Reading room",
    });
    const named = await world.viewer.call().catalog.list();
    expect(named.find((base) => base.id === world.baseId)?.workspaceName).toBe(
      "Reading room",
    );
  });

  it("keeps a team inside its workspace, and a member off the base", async () => {
    const made = await world.owner.call().catalog.createWorkspace({
      name: "Studio",
    });
    const team = await world.owner.call().catalog.createTeam({
      workspaceId: made.id,
      name: "Desk",
    });
    await world.owner.call().catalog.addTeamMember({
      workspaceId: made.id,
      teamId: team.id,
      userId: world.ownerId,
    });
    await world.owner.call().catalog.removeTeamMember({
      workspaceId: made.id,
      teamId: team.id,
      userId: world.ownerId,
    });
    const library =
      (await world.owner.call().catalog.workspaces()).find(
        (workspace) => workspace.name !== "Studio",
      )?.id ?? "";
    expect(
      await errorCode(
        world.owner.call().catalog.setGroupRole({
          baseId: world.baseId,
          groupId: team.id,
          role: "viewer",
        }),
      ),
    ).toBe("unknown_group");
    const shelf = await world.owner.call().catalog.createTeam({
      workspaceId: library,
      name: "Shelf",
    });
    await world.owner.call().catalog.setGroupRole({
      baseId: world.baseId,
      groupId: shelf.id,
      role: "viewer",
    });
    const notes = await world.owner.call().catalog.createTable({
      baseId: world.baseId,
      name: "Notes",
      columns: [{ name: "title", label: "Title", fieldType: "text" }],
    });
    expect(
      await errorCode(
        world.owner.call().catalog.setTableRole({
          tableId: notes.id,
          groupId: team.id,
          role: "viewer",
        }),
      ),
    ).toBe("unknown_group");
    await world.owner.call().catalog.setTableRole({
      tableId: notes.id,
      groupId: shelf.id,
      role: "viewer",
    });
    await world.owner.call().catalog.moveBase({
      baseId: world.baseId,
      workspaceId: made.id,
    });
    const kept = await db
      .selectFrom("attributions")
      .select("id")
      .where("groupId", "=", shelf.id)
      .where("scope", "=", "base")
      .where("scopeId", "=", world.baseId)
      .execute();
    expect(kept).toHaveLength(0);
    const onTable = await db
      .selectFrom("attributions")
      .select("id")
      .where("groupId", "=", shelf.id)
      .where("scope", "=", "table")
      .where("scopeId", "=", notes.id)
      .execute();
    expect(onTable).toHaveLength(0);
    expect(
      await errorCode(
        stranger.call().catalog.addTeamMember({
          workspaceId: made.id,
          teamId: team.id,
          userId: world.ownerId,
        }),
      ),
    ).toBe("unknown_workspace");
    const empty = await world.owner.call().catalog.createBase({
      name: "Spare",
      workspaceId: made.id,
    });
    const asStranger = await stranger.call().catalog.list();
    expect(asStranger.some((base) => base.id === empty.id)).toBe(false);
    expect(library).not.toBe("");
  });

  it("makes a base in the oldest workspace its maker owns when none is named", async () => {
    const owned = await world.owner.call().catalog.workspaces();
    expect(owned.filter((space) => space.role === "owner").length).toBe(2);
    const made = await world.owner.call().catalog.createBase({
      name: "Later",
    });
    const bases = await world.owner.call().catalog.list();
    expect(bases.find((base) => base.id === made.id)?.workspaceId).toBe(
      owned[0]?.id,
    );
  });

  it("leaves an owner when the only one goes", async () => {
    const studio =
      (await world.owner.call().catalog.workspaces()).find(
        (workspace) => workspace.name === "Studio",
      )?.id ?? "";
    const quiet = await world.owner.call().catalog.createBase({
      name: "Quiet",
      workspaceId: studio,
    });
    await withAudit(db, { userId: world.ownerId, source: "web" }, (tx) =>
      bindRole(tx, world.viewerId, "viewer", quiet.id),
    );
    await withAudit(db, { userId: world.ownerId, source: "web" }, (tx) =>
      keepWorkspaceOwner(tx, world.ownerId, undefined),
    );
    const seat = await db
      .selectFrom("workspaceMembers")
      .select("role")
      .where("workspaceId", "=", studio)
      .where("userId", "=", world.viewerId)
      .executeTakeFirst();
    expect(seat?.role).toBe("owner");
  });
});
