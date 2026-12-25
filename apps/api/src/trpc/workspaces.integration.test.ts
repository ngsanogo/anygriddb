/**
 * Workspaces (ADR 0209): an upgrade's shape through the procedures, and
 * the walls. Membership does not open a base. A team does not cross
 * workspaces. A workspace keeps an owner, and keeps its bases.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@tableurdb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertBase, insertTable } from "../data/schema-ops.js";
import { giveOnTableOnly } from "../data/sharing.test-helpers.js";
import { removeBase } from "../data/tables.js";
import type { FileStore } from "../files/index.js";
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

  it("is a person's affair: a token reads and changes none of it", async () => {
    const owner = world.owner.call();
    const workspaceId = (await owner.catalog.workspaces())[0]?.id ?? "";
    const team = await owner.catalog.createTeam({ workspaceId, name: "Night" });
    const calls = {
      whole: await owner.auth.createToken({ name: "whole" }),
      reads: await owner.auth.createToken({
        name: "reads",
        baseIds: [world.baseId],
        readOnly: true,
      }),
    };
    const member = { workspaceId, userId: world.viewerId };
    for (const { token } of Object.values(calls)) {
      const { catalog } = world.owner.call({
        authorization: `Bearer ${token}`,
      });
      // The token is heard: it reads what it may.
      expect(
        (await catalog.list()).some((base) => base.id === world.baseId),
      ).toBe(true);
      const refused = [
        () => catalog.workspaces(),
        () => catalog.workspace({ workspaceId }),
        () => catalog.createWorkspace({ name: "Token's" }),
        () => catalog.updateWorkspace({ workspaceId, name: "Token's" }),
        () => catalog.deleteWorkspace({ workspaceId }),
        () => catalog.setWorkspaceMember({ ...member, role: "owner" }),
        () => catalog.removeWorkspaceMember(member),
        () => catalog.createTeam({ workspaceId, name: "Token's" }),
        () =>
          catalog.updateTeam({ workspaceId, teamId: team.id, name: "Token's" }),
        () => catalog.deleteTeam({ workspaceId, teamId: team.id }),
        () => catalog.addTeamMember({ ...member, teamId: team.id }),
        () => catalog.removeTeamMember({ ...member, teamId: team.id }),
        () => catalog.moveBase({ baseId: world.baseId, workspaceId }),
      ];
      for (const call of refused) {
        expect(await errorCode(call())).toBe("access_denied");
      }
    }
    // The same acts pass for the person.
    expect(
      await errorCode(
        owner.catalog.addTeamMember({ ...member, teamId: team.id }),
      ),
    ).toBe("ok");
    await owner.catalog.deleteTeam({ workspaceId, teamId: team.id });
  });

  it("renames a team, and deletes it with the roles it gave", async () => {
    const owner = world.owner.call();
    const { id: workspaceId } = await owner.catalog.createWorkspace({
      name: "Press",
    });
    const base = await owner.catalog.createBase({
      name: "Issues",
      workspaceId,
    });
    const desk = await owner.catalog.createTeam({ workspaceId, name: "Desk" });
    await owner.catalog.createTeam({ workspaceId, name: "Photo" });
    expect(
      await errorCode(
        owner.catalog.updateTeam({
          workspaceId,
          teamId: desk.id,
          name: "photo",
        }),
      ),
    ).toBe("group_already_exists");
    await owner.catalog.updateTeam({
      workspaceId,
      teamId: desk.id,
      name: "Layout",
    });
    await owner.catalog.setGroupRole({
      baseId: base.id,
      groupId: desk.id,
      role: "editor",
    });
    const named = await owner.catalog.workspace({ workspaceId });
    expect(named.teams.map((team) => team.name)).toEqual(["Layout", "Photo"]);
    const elsewhere = (await owner.catalog.workspaces())[0]?.id ?? "";
    expect(
      await errorCode(
        owner.catalog.deleteTeam({ workspaceId: elsewhere, teamId: desk.id }),
      ),
    ).toBe("unknown_group");
    await owner.catalog.deleteTeam({ workspaceId, teamId: desk.id });
    const left = await owner.catalog.workspace({ workspaceId });
    expect(left.teams.map((team) => team.name)).toEqual(["Photo"]);
    expect(
      await db
        .selectFrom("attributions")
        .select("id")
        .where("groupId", "=", desk.id)
        .execute(),
    ).toEqual([]);
  });

  it("deletes a workspace for good, once it holds no base, the trash included", async () => {
    const owner = world.owner.call();
    const { id: workspaceId } = await owner.catalog.createWorkspace({
      name: "Short-lived",
    });
    const team = await owner.catalog.createTeam({ workspaceId, name: "Crew" });
    const base = await owner.catalog.createBase({ name: "Draft", workspaceId });
    await owner.catalog.deleteBase({ baseId: base.id });
    expect(
      await errorCode(owner.catalog.deleteWorkspace({ workspaceId })),
    ).toBe("workspace_has_bases");
    // Purged from the trash: an empty base holds no file to delete.
    await removeBase(db, {} as FileStore, world.ownerId, base.id, () => {});
    expect(
      await errorCode(
        world.viewer.call().catalog.deleteWorkspace({ workspaceId }),
      ),
    ).toBe("unknown_workspace");
    await owner.catalog.deleteWorkspace({ workspaceId });
    expect(await errorCode(owner.catalog.workspace({ workspaceId }))).toBe(
      "unknown_workspace",
    );
    expect(
      await db
        .selectFrom("groups")
        .select("id")
        .where("id", "=", team.id)
        .execute(),
    ).toEqual([]);
  });

  it("takes a base only from someone in it", async () => {
    const owner = world.owner.call();
    const { id: workspaceId } = await owner.catalog.createWorkspace({
      name: "Closed",
    });
    const place = (userId: string) =>
      errorCode(insertBase(db, userId, { name: "Put in", workspaceId }));
    expect(await place(world.viewerId)).toBe("unknown_workspace");
    expect(await place(world.ownerId)).toBe("ok");
  });

  it("takes along whoever holds a role on one table of a moved base alone, and no one else", async () => {
    const owner = world.owner.call();
    const { id: from } = await owner.catalog.createWorkspace({ name: "From" });
    const { id: to } = await owner.catalog.createWorkspace({ name: "To" });
    const moved = await owner.catalog.createBase({
      name: "Moved",
      workspaceId: from,
    });
    const stays = await owner.catalog.createBase({
      name: "Stays",
      workspaceId: from,
    });
    const strangerId = (
      await db
        .selectFrom("users")
        .select("id")
        .where("email", "=", `stranger-${suffix}@example.org`)
        .executeTakeFirstOrThrow()
    ).id;
    for (const [base, userId] of [
      [moved, world.viewerId],
      [stays, strangerId],
    ] as const) {
      const { id: tableId } = await insertTable(db, world.ownerId, {
        baseId: base.id,
        name: "Notes",
        columns: [{ name: "title", label: "Title", fieldType: "text" }],
      });
      await giveOnTableOnly(db, world.ownerId, tableId, userId, "viewer");
    }
    await owner.catalog.moveBase({ baseId: moved.id, workspaceId: to });
    const { members } = await owner.catalog.workspace({ workspaceId: to });
    expect(members.map(({ id, role }) => ({ id, role }))).toEqual(
      expect.arrayContaining([
        { id: world.ownerId, role: "owner" },
        { id: world.viewerId, role: "member" },
      ]),
    );
    expect(members).toHaveLength(2);
  });
});
