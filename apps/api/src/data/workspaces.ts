/**
 * Workspaces above bases (ADR 0209). Membership here does not grant a role
 * on a base: a base is still reached only by an attribution. A team is a
 * group of one workspace, given a role on a base the same way as any group.
 */
import { AppError } from "@anygriddb/core";
import type { Database } from "@anygriddb/db";
import { sql } from "kysely";
import { type AuditTx, withAudit } from "./audit-context.js";
import { ERASED_USER_ID } from "./erasure.js";
import { postgresCode } from "./pg-error.js";

/** An id no team has: a list that must match nothing. */
const NO_TEAM = "00000000-0000-0000-0000-000000000000";

/**
 * Whether someone reaches the base `bases` names: a role of theirs or of
 * a group they are in, on the base or on one of its tables, not ended.
 */
function reachedBy(userId: string) {
  return sql<boolean>`exists (
    select 1 from attributions a
    where (a.user_id = ${userId}
      or a.group_id in (select group_id from group_members where user_id = ${userId}))
      and (a.ends_at is null or a.ends_at > now())
      and ((a.scope = 'base' and a.scope_id = bases.id)
        or (a.scope = 'table' and a.scope_id in
          (select t.id from data_tables t where t.base_id = bases.id)))
  )`;
}

export async function workspaceForNewBase(
  tx: AuditTx,
  userId: string,
  workspaceId: string | undefined,
): Promise<string> {
  if (workspaceId !== undefined) {
    const member = await tx
      .selectFrom("workspaceMembers as m")
      .innerJoin("workspaces as w", "w.id", "m.workspaceId")
      .select("m.role")
      .where("m.workspaceId", "=", workspaceId)
      .where("m.userId", "=", userId)
      .where("w.deletedAt", "is", null)
      .executeTakeFirst();
    if (!member) throw new AppError("unknown_workspace");
    return workspaceId;
  }
  // The oldest they own: a caller that names none, as every one did
  // before workspaces, keeps making bases where it made them.
  const owned = await tx
    .selectFrom("workspaceMembers as m")
    .innerJoin("workspaces as w", "w.id", "m.workspaceId")
    .select("m.workspaceId")
    .where("m.userId", "=", userId)
    .where("m.role", "=", "owner")
    .where("w.deletedAt", "is", null)
    .orderBy("w.createdAt")
    .orderBy("w.id")
    .executeTakeFirst();
  if (owned) return owned.workspaceId;
  // No name of its own: one taken from the base would tell whoever joins
  // the workspace later of a base they may not open.
  const created = await tx
    .insertInto("workspaces")
    .values({ name: null, createdBy: userId })
    .returning("id")
    .executeTakeFirstOrThrow();
  await tx
    .insertInto("workspaceMembers")
    .values({ workspaceId: created.id, userId, role: "owner" })
    .execute();
  return created.id;
}

/** A base role joins its workspace, without changing an owner into a member. */
export async function ensureWorkspaceMember(
  tx: AuditTx,
  baseId: string,
  userId: string,
): Promise<void> {
  if (userId === ERASED_USER_ID) return;
  const base = await tx
    .selectFrom("bases")
    .select("workspaceId")
    .where("id", "=", baseId)
    .executeTakeFirst();
  if (!base) return;
  await tx
    .insertInto("workspaceMembers")
    .values({ workspaceId: base.workspaceId, userId, role: "member" })
    .onConflict((oc) => oc.columns(["workspaceId", "userId"]).doNothing())
    .execute();
}

/** Holds the workspace until the transaction ends, so two owner changes wait. */
async function lockWorkspace(tx: AuditTx, workspaceId: string): Promise<void> {
  const row = await tx
    .selectFrom("workspaces")
    .select("id")
    .where("id", "=", workspaceId)
    .where("deletedAt", "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw new AppError("unknown_workspace");
}

async function ownedWorkspace(
  tx: AuditTx | Database,
  workspaceId: string,
  userId: string,
): Promise<void> {
  const row = await tx
    .selectFrom("workspaceMembers as m")
    .innerJoin("workspaces as w", "w.id", "m.workspaceId")
    .select("m.role")
    .where("m.workspaceId", "=", workspaceId)
    .where("m.userId", "=", userId)
    .where("m.role", "=", "owner")
    .where("w.deletedAt", "is", null)
    .executeTakeFirst();
  if (!row) throw new AppError("unknown_workspace");
}

async function ownerCount(tx: AuditTx, workspaceId: string): Promise<number> {
  const row = await tx
    .selectFrom("workspaceMembers")
    .select(sql<string>`count(*)`.as("n"))
    .where("workspaceId", "=", workspaceId)
    .where("role", "=", "owner")
    .executeTakeFirstOrThrow();
  return Number(row.n);
}

export async function listWorkspaces(db: Database, userId: string) {
  const rows = await db
    .selectFrom("workspaceMembers as m")
    .innerJoin("workspaces as w", "w.id", "m.workspaceId")
    .select([
      "w.id",
      "w.name",
      "w.description",
      "m.role",
      // The bases of it they open: a role on one base tells nothing of
      // the others.
      sql<string>`(select count(*) from bases where bases.workspace_id = w.id and bases.deleted_at is null and ${reachedBy(userId)})`.as(
        "bases",
      ),
    ])
    .where("m.userId", "=", userId)
    .where("w.deletedAt", "is", null)
    .orderBy("w.createdAt")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    role: row.role,
    bases: Number(row.bases),
  }));
}

export async function createWorkspace(
  db: Database,
  userId: string,
  input: { name: string; description?: string },
): Promise<{ id: string }> {
  return withAudit(db, { userId, source: "web" }, async (tx) => {
    const created = await tx
      .insertInto("workspaces")
      .values({
        name: input.name,
        description: input.description ?? null,
        createdBy: userId,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await tx
      .insertInto("workspaceMembers")
      .values({ workspaceId: created.id, userId, role: "owner" })
      .execute();
    return { id: created.id };
  });
}

/**
 * A workspace as one of its people reads it. Its owners see who is in it
 * and every team, to manage them. A member sees themselves and the teams
 * they are in: a role on one base does not tell them who else works in
 * the workspace. Either sees only the bases they reach, and owners how
 * many others it holds, which keep it from being deleted.
 */
export async function readWorkspace(
  db: Database,
  userId: string,
  workspaceId: string,
) {
  const member = await db
    .selectFrom("workspaceMembers as m")
    .innerJoin("workspaces as w", "w.id", "m.workspaceId")
    .select(["w.id", "w.name", "w.description", "m.role"])
    .where("m.workspaceId", "=", workspaceId)
    .where("m.userId", "=", userId)
    .where("w.deletedAt", "is", null)
    .executeTakeFirst();
  if (!member) throw new AppError("unknown_workspace");
  const owner = member.role === "owner";
  const members = await db
    .selectFrom("workspaceMembers as m")
    .innerJoin("users as u", "u.id", "m.userId")
    .select(["u.id", "u.displayName", "m.role"])
    .where("m.workspaceId", "=", workspaceId)
    .where("u.id", "<>", ERASED_USER_ID)
    .$if(!owner, (query) => query.where("u.id", "=", userId))
    .orderBy(sql`lower(u.display_name)`)
    .execute();
  const teamMembers = await db
    .selectFrom("groupMembers as gm")
    .innerJoin("groups as g", "g.id", "gm.groupId")
    .select(["gm.groupId", "gm.userId"])
    .where("g.workspaceId", "=", workspaceId)
    .$if(!owner, (query) => query.where("gm.userId", "=", userId))
    .execute();
  const teams = await db
    .selectFrom("groups as g")
    .select(["g.id", "g.displayName", "g.description"])
    .where("g.workspaceId", "=", workspaceId)
    .$if(!owner, (query) =>
      query.where(
        "g.id",
        "in",
        teamMembers.length === 0
          ? [NO_TEAM]
          : teamMembers.map((seat) => seat.groupId),
      ),
    )
    .orderBy(sql`lower(g.display_name)`)
    .execute();
  const held = await db
    .selectFrom("bases")
    .select(["id", "name", reachedBy(userId).as("reached")])
    .where("workspaceId", "=", workspaceId)
    .where("deletedAt", "is", null)
    .orderBy("name")
    .execute();
  const bases = held
    .filter((base) => base.reached)
    .map((base) => ({ id: base.id, name: base.name }));
  return {
    id: member.id,
    name: member.name,
    description: member.description,
    role: member.role,
    members: members.map((row) => ({
      id: row.id,
      displayName: row.displayName,
      role: row.role,
    })),
    teams: teams.map((row) => ({
      id: row.id,
      name: row.displayName,
      description: row.description,
      members: teamMembers
        .filter((seat) => seat.groupId === row.id)
        .map((seat) => seat.userId),
    })),
    bases,
    /** Bases of the workspace the reader does not reach: owners only. */
    otherBases: owner ? held.length - bases.length : 0,
  };
}

export async function updateWorkspace(
  db: Database,
  userId: string,
  input: {
    workspaceId: string;
    name?: string;
    description?: string | null;
  },
): Promise<void> {
  await withAudit(db, { userId, source: "web" }, async (tx) => {
    await ownedWorkspace(tx, input.workspaceId, userId);
    const changes = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
    };
    if (Object.keys(changes).length === 0) return;
    await tx
      .updateTable("workspaces")
      .set(changes)
      .where("id", "=", input.workspaceId)
      .execute();
  });
}

export async function deleteWorkspace(
  db: Database,
  userId: string,
  workspaceId: string,
): Promise<void> {
  await withAudit(db, { userId, source: "web" }, async (tx) => {
    await ownedWorkspace(tx, workspaceId, userId);
    const bases = await tx
      .selectFrom("bases")
      .select(sql<string>`count(*)`.as("n"))
      .where("workspaceId", "=", workspaceId)
      .executeTakeFirstOrThrow();
    if (Number(bases.n) > 0) throw new AppError("workspace_has_bases");
    await tx
      .updateTable("workspaces")
      .set({ deletedAt: sql`now()`, deletedBy: userId })
      .where("id", "=", workspaceId)
      .execute();
  });
}

export async function setWorkspaceMember(
  db: Database,
  actorId: string,
  input: { workspaceId: string; userId: string; role: "owner" | "member" },
): Promise<void> {
  if (input.userId === ERASED_USER_ID) throw new AppError("unknown_account");
  await withAudit(db, { userId: actorId, source: "web" }, async (tx) => {
    await lockWorkspace(tx, input.workspaceId);
    await ownedWorkspace(tx, input.workspaceId, actorId);
    const member = await tx
      .selectFrom("workspaceMembers")
      .select("role")
      .where("workspaceId", "=", input.workspaceId)
      .where("userId", "=", input.userId)
      .executeTakeFirst();
    if (!member) throw new AppError("unknown_account");
    if (
      member.role === "owner" &&
      input.role !== "owner" &&
      (await ownerCount(tx, input.workspaceId)) < 2
    ) {
      throw new AppError("workspace_keeps_owner");
    }
    await tx
      .updateTable("workspaceMembers")
      .set({ role: input.role })
      .where("workspaceId", "=", input.workspaceId)
      .where("userId", "=", input.userId)
      .execute();
  });
}

export async function removeWorkspaceMember(
  db: Database,
  actorId: string,
  input: { workspaceId: string; userId: string },
): Promise<void> {
  await withAudit(db, { userId: actorId, source: "web" }, async (tx) => {
    await lockWorkspace(tx, input.workspaceId);
    await ownedWorkspace(tx, input.workspaceId, actorId);
    const member = await tx
      .selectFrom("workspaceMembers")
      .select("role")
      .where("workspaceId", "=", input.workspaceId)
      .where("userId", "=", input.userId)
      .executeTakeFirst();
    if (!member) return;
    if (
      member.role === "owner" &&
      (await ownerCount(tx, input.workspaceId)) < 2
    ) {
      throw new AppError("workspace_keeps_owner");
    }
    await tx
      .deleteFrom("groupMembers")
      .where("userId", "=", input.userId)
      .where("groupId", "in", (eb) =>
        eb
          .selectFrom("groups")
          .select("id")
          .where("workspaceId", "=", input.workspaceId),
      )
      .execute();
    await tx
      .deleteFrom("workspaceMembers")
      .where("workspaceId", "=", input.workspaceId)
      .where("userId", "=", input.userId)
      .execute();
  });
}

export async function createTeam(
  db: Database,
  userId: string,
  input: { workspaceId: string; name: string; description?: string },
): Promise<{ id: string }> {
  try {
    return await withAudit(db, { userId, source: "web" }, async (tx) => {
      await ownedWorkspace(tx, input.workspaceId, userId);
      const created = await tx
        .insertInto("groups")
        .values({
          displayName: input.name,
          description: input.description ?? null,
          provider: null,
          externalId: null,
          workspaceId: input.workspaceId,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return { id: created.id };
    });
  } catch (error) {
    if (postgresCode(error) === "23505") {
      throw new AppError("group_already_exists");
    }
    throw error;
  }
}

async function teamOf(
  tx: AuditTx,
  workspaceId: string,
  teamId: string,
): Promise<void> {
  const team = await tx
    .selectFrom("groups")
    .select("id")
    .where("id", "=", teamId)
    .where("workspaceId", "=", workspaceId)
    .executeTakeFirst();
  if (!team) throw new AppError("unknown_group");
}

export async function addTeamMember(
  db: Database,
  actorId: string,
  input: { workspaceId: string; teamId: string; userId: string },
): Promise<void> {
  await withAudit(db, { userId: actorId, source: "web" }, async (tx) => {
    await ownedWorkspace(tx, input.workspaceId, actorId);
    await teamOf(tx, input.workspaceId, input.teamId);
    const member = await tx
      .selectFrom("workspaceMembers")
      .select("userId")
      .where("workspaceId", "=", input.workspaceId)
      .where("userId", "=", input.userId)
      .where("userId", "<>", ERASED_USER_ID)
      .executeTakeFirst();
    if (!member) throw new AppError("unknown_account");
    await tx
      .insertInto("groupMembers")
      .values({ groupId: input.teamId, userId: input.userId })
      .onConflict((oc) => oc.columns(["groupId", "userId"]).doNothing())
      .execute();
  });
}

export async function removeTeamMember(
  db: Database,
  actorId: string,
  input: { workspaceId: string; teamId: string; userId: string },
): Promise<void> {
  await withAudit(db, { userId: actorId, source: "web" }, async (tx) => {
    await ownedWorkspace(tx, input.workspaceId, actorId);
    await teamOf(tx, input.workspaceId, input.teamId);
    await tx
      .deleteFrom("groupMembers")
      .where("groupId", "=", input.teamId)
      .where("userId", "=", input.userId)
      .execute();
  });
}

/**
 * The account is about to go. A workspace it alone owns keeps an owner:
 * the named successor, or the earliest other member. Nobody else means
 * the erasure stops, as a base's last owner does.
 */
export async function keepWorkspaceOwner(
  tx: AuditTx,
  userId: string,
  successorId: string | undefined,
): Promise<void> {
  const owned = await tx
    .selectFrom("workspaceMembers as m")
    .innerJoin("workspaces as w", "w.id", "m.workspaceId")
    .select("m.workspaceId")
    .where("m.userId", "=", userId)
    .where("m.role", "=", "owner")
    .where("w.deletedAt", "is", null)
    .execute();
  for (const space of owned) {
    await lockWorkspace(tx, space.workspaceId);
    const others = await tx
      .selectFrom("workspaceMembers")
      .select("userId")
      .where("workspaceId", "=", space.workspaceId)
      .where("role", "=", "owner")
      .where("userId", "<>", userId)
      .execute();
    if (others.length > 0) continue;
    const named =
      successorId !== undefined && successorId !== userId
        ? successorId
        : undefined;
    const earliest =
      named ??
      (
        await tx
          .selectFrom("workspaceMembers")
          .select("userId")
          .where("workspaceId", "=", space.workspaceId)
          .where("userId", "<>", userId)
          .where("userId", "<>", ERASED_USER_ID)
          .orderBy("createdAt")
          .executeTakeFirst()
      )?.userId;
    if (earliest === undefined) throw new AppError("workspace_keeps_owner");
    await tx
      .insertInto("workspaceMembers")
      .values({
        workspaceId: space.workspaceId,
        userId: earliest,
        role: "owner",
      })
      .onConflict((conflict) =>
        conflict
          .columns(["workspaceId", "userId"])
          .doUpdateSet({ role: "owner" }),
      )
      .execute();
  }
}

export async function moveBaseToWorkspace(
  db: Database,
  userId: string,
  input: { baseId: string; workspaceId: string },
): Promise<void> {
  await withAudit(db, { userId, source: "web" }, async (tx) => {
    const base = await tx
      .selectFrom("bases")
      .select(["id", "workspaceId"])
      .where("id", "=", input.baseId)
      .where("deletedAt", "is", null)
      .forUpdate()
      .executeTakeFirst();
    const owner = await tx
      .selectFrom("attributions")
      .select("id")
      .where("scope", "=", "base")
      .where("scopeId", "=", input.baseId)
      .where("userId", "=", userId)
      .where("role", "=", "owner")
      .where((eb) =>
        eb.or([eb("endsAt", "is", null), eb("endsAt", ">", sql<Date>`now()`)]),
      )
      .executeTakeFirst();
    if (!base || !owner) throw new AppError("unknown_base");
    await ownedWorkspace(tx, input.workspaceId, userId);
    if (base.workspaceId === input.workspaceId) return;
    const leaving = await tx
      .selectFrom("groups")
      .select("id")
      .where("workspaceId", "is not", null)
      .where("workspaceId", "<>", input.workspaceId)
      .execute();
    const teamIds = leaving.map((group) => group.id);
    if (teamIds.length > 0) {
      // A team of the workspace the base leaves no longer reaches it, on
      // the base or on one of its tables. An instance group keeps its role.
      await tx
        .deleteFrom("attributions")
        .where("scope", "=", "base")
        .where("scopeId", "=", input.baseId)
        .where("groupId", "in", teamIds)
        .execute();
      await tx
        .deleteFrom("attributions")
        .where("scope", "=", "table")
        .where("scopeId", "in", (eb) =>
          eb
            .selectFrom("dataTables")
            .select("id")
            .where("baseId", "=", input.baseId),
        )
        .where("groupId", "in", teamIds)
        .execute();
    }
    await tx
      .updateTable("bases")
      .set({ workspaceId: input.workspaceId })
      .where("id", "=", input.baseId)
      .execute();
  });
}
