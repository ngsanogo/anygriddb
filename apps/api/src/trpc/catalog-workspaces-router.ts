/**
 * Workspaces and their teams (ADR 0209). A procedure checks membership
 * itself: belonging to a workspace grants no role on a base.
 */
import {
  createTeamInputSchema,
  createWorkspaceInputSchema,
  moveBaseInputSchema,
  teamMemberInputSchema,
  updateWorkspaceInputSchema,
  workspaceIdInputSchema,
  workspaceMemberInputSchema,
  workspaceUserInputSchema,
} from "@anygriddb/core";
import {
  addTeamMember,
  createTeam,
  createWorkspace,
  deleteWorkspace,
  listWorkspaces,
  moveBaseToWorkspace,
  readWorkspace,
  removeTeamMember,
  removeWorkspaceMember,
  setWorkspaceMember,
  updateWorkspace,
} from "../data/workspaces.js";
import { authorize, handle } from "./guard.js";
import { asking } from "./init.js";

const asks = { exception: "workspaces" } as const;

export const catalogWorkspaceProcedures = {
  workspaces: asking(asks).query(({ ctx }) =>
    handle(ctx, async () => {
      const { user } = await authorize(ctx);
      return listWorkspaces(ctx.db, user.id);
    }),
  ),
  workspace: asking(asks)
    .input(workspaceIdInputSchema)
    .query(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user } = await authorize(ctx);
        return readWorkspace(ctx.db, user.id, input.workspaceId);
      }),
    ),
  createWorkspace: asking(asks)
    .input(createWorkspaceInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user } = await authorize(ctx);
        return createWorkspace(ctx.db, user.id, input);
      }),
    ),
  updateWorkspace: asking(asks)
    .input(updateWorkspaceInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user } = await authorize(ctx);
        await updateWorkspace(ctx.db, user.id, input);
        return { ok: true as const };
      }),
    ),
  deleteWorkspace: asking(asks)
    .input(workspaceIdInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user } = await authorize(ctx);
        await deleteWorkspace(ctx.db, user.id, input.workspaceId);
        return { ok: true as const };
      }),
    ),
  setWorkspaceMember: asking(asks)
    .input(workspaceMemberInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user } = await authorize(ctx);
        await setWorkspaceMember(ctx.db, user.id, input);
        return { ok: true as const };
      }),
    ),
  removeWorkspaceMember: asking(asks)
    .input(workspaceUserInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user } = await authorize(ctx);
        await removeWorkspaceMember(ctx.db, user.id, input);
        return { ok: true as const };
      }),
    ),
  createTeam: asking(asks)
    .input(createTeamInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user } = await authorize(ctx);
        return createTeam(ctx.db, user.id, input);
      }),
    ),
  addTeamMember: asking(asks)
    .input(teamMemberInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user } = await authorize(ctx);
        await addTeamMember(ctx.db, user.id, input);
        return { ok: true as const };
      }),
    ),
  removeTeamMember: asking(asks)
    .input(teamMemberInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user } = await authorize(ctx);
        await removeTeamMember(ctx.db, user.id, input);
        return { ok: true as const };
      }),
    ),
  moveBase: asking(asks)
    .input(moveBaseInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user } = await authorize(ctx);
        await moveBaseToWorkspace(ctx.db, user.id, input);
        return { ok: true as const };
      }),
    ),
};
