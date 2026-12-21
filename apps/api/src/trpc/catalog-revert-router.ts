import {
  AppError,
  earlierInputSchema,
  type ErrorCode,
  type RevertKind,
  revertCatalogInputSchema,
} from "@anygriddb/core";
import { canEditView, viewAuthor } from "../data/views.js";
import { listEarlier, locateRevert, revertCatalog } from "../data/revert.js";
import { publishCatalog } from "../realtime/channels.js";
import {
  authorize,
  baseAccess,
  grantedToPerson,
  handle,
  tableAccess,
} from "./guard.js";
import type { Context } from "./context.js";
import { asking } from "./init.js";
import { logFault } from "../http.js";

function logPublish(ctx: Context) {
  return (error: unknown) => logFault(ctx.req, error, "catalog publish failed");
}

/**
 * What `locateRevert` answers for an id of each kind that names nothing:
 * whoever holds no role where it is gets the same answer.
 */
const REVERT_ABSENT = {
  base: "no_row",
  table: "no_row",
  column: "unknown_column",
  view: "no_row",
  folder: "unknown_folder",
  dashboard: "unknown_dashboard",
  widget: "unknown_widget",
  automation: "no_row",
  webhook: "no_row",
} as const satisfies Record<RevertKind, ErrorCode>;

async function guarded(
  ctx: Context,
  kind: (typeof earlierInputSchema)["_output"]["kind"],
  id: string,
) {
  const actor = await authorize(ctx);
  const loaded = await locateRevert(ctx.db, kind, id);
  const absent = REVERT_ABSENT[kind];
  if (kind === "view") {
    if (!loaded.tableId || !loaded.view) throw new AppError("no_row");
    const { user, role, bindings, table } = await tableAccess(
      ctx,
      actor,
      loaded.tableId,
      "rows.read",
      absent,
    );
    if (
      loaded.personal ||
      !canEditView(loaded.view, user.id, role, { bindings, table })
    ) {
      throw new AppError("access_denied");
    }
    // An earlier version is shown and put back whole, with what it says of
    // the fields their rules hide: it is for those who see every field.
    const author = await viewAuthor(
      ctx.db,
      { userId: user.id, bindings },
      table,
      loaded.view,
      role,
      grantedToPerson(ctx, role, "members.manage"),
    );
    if (author.hidden.size > 0) throw new AppError("access_denied");
    return { userId: user.id, loaded: { ...loaded, author } };
  }
  if (loaded.tableId) {
    const { user } = await tableAccess(
      ctx,
      actor,
      loaded.tableId,
      "schema.manage",
      absent,
    );
    return { userId: user.id, loaded };
  }
  const { user } = await baseAccess(
    ctx,
    actor,
    loaded.baseId,
    "schema.manage",
    "base",
    absent,
  );
  return { userId: user.id, loaded };
}

export const catalogRevertProcedures = {
  earlier: asking({
    asks: ["schema.manage"],
    also: [
      "rows.read",
      "views.manage",
      "publish",
      "data.export",
      "members.manage",
    ],
  })
    .input(earlierInputSchema)
    .query(({ ctx, input }) =>
      handle(ctx, async () => {
        const { loaded } = await guarded(ctx, input.kind, input.id);
        return {
          events: await listEarlier(ctx.db, input.kind, input.id, loaded),
        };
      }),
    ),
  revert: asking({
    asks: ["schema.manage"],
    also: [
      "rows.read",
      "views.manage",
      "publish",
      "data.export",
      "members.manage",
    ],
  })
    .input(revertCatalogInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { userId, loaded } = await guarded(ctx, input.kind, input.id);
        await revertCatalog(
          ctx.db,
          userId,
          input,
          loaded,
          ctx.env.AUTH_ENCRYPTION_KEY,
        );
        await publishCatalog(ctx.bus, loaded.baseId, logPublish(ctx));
        return { ok: true as const };
      }),
    ),
};
