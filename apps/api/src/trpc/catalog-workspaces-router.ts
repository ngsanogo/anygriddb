/**
 * Workspaces and their teams (ADR 0209, 0213). A procedure checks
 * membership itself: belonging to a workspace grants no role on a base.
 */
import {
  AppError,
  createTeamInputSchema,
  createWorkspaceInputSchema,
  moveBaseInputSchema,
  teamIdInputSchema,
  teamMemberInputSchema,
  updateTeamInputSchema,
  updateWorkspaceInputSchema,
  workspaceIdInputSchema,
  workspaceMemberInputSchema,
  workspaceUserInputSchema,
} from "@anygriddb/core";
import { tellOwnersOfRole } from "../data/role-notices.js";
import {
  addTeamMember,
  createTeam,
  createWorkspace,
  deleteTeam,
  deleteWorkspace,
  listWorkspaces,
  moveBaseToWorkspace,
  readWorkspace,
  removeTeamMember,
  removeWorkspaceMember,
  setWorkspaceMember,
  updateTeam,
  updateWorkspace,
} from "../data/workspaces.js";
import { publishCatalog } from "../realtime/channels.js";
import { roleNoticeDeps } from "./admin-procedure.js";
import { logPublish } from "./catalog-shared.js";
import type { Context } from "./context.js";
import { type Actor, authorize, handle } from "./guard.js";
import { asking } from "./init.js";

const asks = { exception: "workspaces" } as const;

/**
 * Who is in a workspace and its teams decides who reaches its bases: a
 * person's affair (ADR 0151). No API token reads or changes it, whatever
 * its scope.
 */
async function person(ctx: Context, creating = false): Promise<Actor> {
  const actor = await authorize(ctx, creating);
  // Known once the caller is: `authorize` reads the token.
  if (ctx.tokenScope) throw new AppError("access_denied");
  return actor;
}

/** Whose workspaces a page reads: the person acted as, or the caller. */
async function readerId(ctx: Context): Promise<string> {
  const { user } = await person(ctx);
  return user.actingAs?.id ?? user.id;
}

/** Who changes one: in their own name, never while acting as someone. */
async function changerId(ctx: Context, creating = false): Promise<string> {
  const { user } = await person(ctx, creating);
  if (user.actingAs) throw new AppError("acting_as");
  return user.id;
}

const done = { ok: true as const };

export const catalogWorkspaceProcedures = {
  workspaces: asking(asks).query(({ ctx }) =>
    handle(ctx, async () => listWorkspaces(ctx.db, await readerId(ctx))),
  ),
  workspace: asking(asks)
    .input(workspaceIdInputSchema)
    .query(({ ctx, input }) =>
      handle(ctx, async () =>
        readWorkspace(ctx.db, await readerId(ctx), input.workspaceId),
      ),
    ),
  createWorkspace: asking(asks)
    .input(createWorkspaceInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () =>
        createWorkspace(ctx.db, await changerId(ctx, true), input),
      ),
    ),
  updateWorkspace: asking(asks)
    .input(updateWorkspaceInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        await updateWorkspace(ctx.db, await changerId(ctx), input);
        return done;
      }),
    ),
  deleteWorkspace: asking(asks)
    .input(workspaceIdInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        await deleteWorkspace(ctx.db, await changerId(ctx), input.workspaceId);
        return done;
      }),
    ),
  setWorkspaceMember: asking(asks)
    .input(workspaceMemberInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        await setWorkspaceMember(ctx.db, await changerId(ctx), input);
        return done;
      }),
    ),
  removeWorkspaceMember: asking(asks)
    .input(workspaceUserInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        await removeWorkspaceMember(ctx.db, await changerId(ctx), input);
        return done;
      }),
    ),
  createTeam: asking(asks)
    .input(createTeamInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => createTeam(ctx.db, await changerId(ctx), input)),
    ),
  updateTeam: asking(asks)
    .input(updateTeamInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        await updateTeam(ctx.db, await changerId(ctx), input);
        return done;
      }),
    ),
  deleteTeam: asking(asks)
    .input(teamIdInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        await deleteTeam(ctx.db, await changerId(ctx), input);
        return done;
      }),
    ),
  addTeamMember: asking(asks)
    .input(teamMemberInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const actorId = await changerId(ctx);
        const { teamId: groupId, userId } = input;
        const { roles } = await addTeamMember(ctx.db, actorId, input);
        // As for an instance's group: whoever answers for a base learns
        // who reaches it through the team (ROADMAP #91).
        if (roles.length > 0) {
          const deps = await roleNoticeDeps(ctx);
          for (const { baseId, role } of roles) {
            await tellOwnersOfRole(deps, {
              baseId,
              actorId,
              gift: { to: "member", userId, groupId, role },
            });
          }
        }
        return done;
      }),
    ),
  removeTeamMember: asking(asks)
    .input(teamMemberInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        await removeTeamMember(ctx.db, await changerId(ctx), input);
        return done;
      }),
    ),
  moveBase: asking(asks)
    .input(moveBaseInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        await moveBaseToWorkspace(ctx.db, await changerId(ctx), input);
        await publishCatalog(ctx.bus, input.baseId, logPublish(ctx));
        return done;
      }),
    ),
};
