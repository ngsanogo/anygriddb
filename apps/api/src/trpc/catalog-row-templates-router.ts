/**
 * What a new row of a table may start from (ADR 0228).
 */
import {
  AppError,
  createRowTemplateInputSchema,
  deleteRowTemplateInputSchema,
  listRowTemplatesInputSchema,
  updateRowTemplateInputSchema,
  viewAllowance,
} from "@tableurdb/core";
import { hiddenColumnNames } from "../data/acl.js";
import { loadEngine } from "../data/engine.js";
import {
  createRowTemplate,
  deleteRowTemplate,
  listRowTemplates,
  rowTemplateTable,
  updateRowTemplate,
} from "../data/row-templates.js";
import { publishViews } from "../realtime/channels.js";
import { logPublish } from "./catalog-shared.js";
import type { Context } from "./context.js";
import {
  authorize,
  guardTable,
  handle,
  type TableAccess,
  tableAccess,
} from "./guard.js";
import { asking } from "./init.js";

/** The fields a reader sees of a table, once it is theirs to open. */
async function reach(ctx: Context, access: TableAccess) {
  const { user, bindings, table } = access;
  const { engine } = await loadEngine(ctx.db, table.id, () => false);
  return {
    user,
    table,
    // Whoever a list of views binds sees the fields of those views alone
    // (ADR 0211): a template would tell them of others.
    bound: viewAllowance(bindings, table.id, table.baseId) !== null,
    fields: {
      columns: engine.table.columns,
      hidden: await hiddenColumnNames(
        ctx.db,
        { userId: user.id, bindings },
        table,
      ),
    },
  };
}

async function reachToChange(ctx: Context, access: TableAccess) {
  const reached = await reach(ctx, access);
  if (reached.bound) throw new AppError("access_denied");
  return reached;
}

/**
 * The same, from a template's id: who asks comes first, and whoever holds
 * no role on its table is answered as if it named nothing.
 */
async function reachTemplate(ctx: Context, templateId: string) {
  const actor = await authorize(ctx);
  const tableId = await rowTemplateTable(ctx.db, templateId);
  return reachToChange(
    ctx,
    await tableAccess(
      ctx,
      actor,
      tableId,
      "views.manage",
      "unknown_row_template",
    ),
  );
}

export const catalogRowTemplateProcedures = {
  rowTemplates: asking({ asks: ["rows.read"] })
    .input(listRowTemplatesInputSchema)
    .query(({ ctx, input }) =>
      handle(ctx, async () => {
        const { table, bound, fields } = await reach(
          ctx,
          await guardTable(ctx, input.tableId, "rows.read"),
        );
        return {
          templates: bound
            ? []
            : await listRowTemplates(ctx.db, table.id, fields),
          /** Not for who is limited to some views, whatever their role. */
          editable: !bound,
        };
      }),
    ),
  createRowTemplate: asking({ asks: ["views.manage"] })
    .input(createRowTemplateInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user, table, fields } = await reachToChange(
          ctx,
          await guardTable(ctx, input.tableId, "views.manage"),
        );
        const made = await createRowTemplate(ctx.db, user.id, input, fields);
        await publishViews(ctx.bus, table.baseId, table.id, logPublish(ctx));
        return made;
      }),
    ),
  updateRowTemplate: asking({ asks: ["views.manage"] })
    .input(updateRowTemplateInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user, table, fields } = await reachTemplate(
          ctx,
          input.templateId,
        );
        await updateRowTemplate(ctx.db, user.id, input, fields);
        await publishViews(ctx.bus, table.baseId, table.id, logPublish(ctx));
        return { ok: true as const };
      }),
    ),
  deleteRowTemplate: asking({ asks: ["views.manage"] })
    .input(deleteRowTemplateInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user, table } = await reachTemplate(ctx, input.templateId);
        await deleteRowTemplate(ctx.db, user.id, input.templateId);
        await publishViews(ctx.bus, table.baseId, table.id, logPublish(ctx));
        return { ok: true as const };
      }),
    ),
};
