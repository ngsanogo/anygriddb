/**
 * What a new row of a table may start from (ADR 0228).
 */
import {
  AppError,
  createRowTemplateInputSchema,
  deleteRowTemplateInputSchema,
  listRowTemplatesInputSchema,
  type Permission,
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
import { guardTable, handle } from "./guard.js";
import { asking } from "./init.js";

/** Who asks, the table, and the fields they see of it. */
async function reach(ctx: Context, tableId: string, asked: Permission) {
  const { user, bindings, table } = await guardTable(ctx, tableId, asked);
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

async function reachToChange(ctx: Context, tableId: string) {
  const reached = await reach(ctx, tableId, "views.manage");
  if (reached.bound) throw new AppError("access_denied");
  return reached;
}

export const catalogRowTemplateProcedures = {
  rowTemplates: asking({ asks: ["rows.read"] })
    .input(listRowTemplatesInputSchema)
    .query(({ ctx, input }) =>
      handle(ctx, async () => {
        const { table, bound, fields } = await reach(
          ctx,
          input.tableId,
          "rows.read",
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
        const { user, table, fields } = await reachToChange(ctx, input.tableId);
        const made = await createRowTemplate(ctx.db, user.id, input, fields);
        await publishViews(ctx.bus, table.baseId, table.id, logPublish(ctx));
        return made;
      }),
    ),
  updateRowTemplate: asking({ asks: ["views.manage"] })
    .input(updateRowTemplateInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const { user, table, fields } = await reachToChange(
          ctx,
          await rowTemplateTable(ctx.db, input.templateId),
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
        const { user, table } = await reachToChange(
          ctx,
          await rowTemplateTable(ctx.db, input.templateId),
        );
        await deleteRowTemplate(ctx.db, user.id, input.templateId);
        await publishViews(ctx.bus, table.baseId, table.id, logPublish(ctx));
        return { ok: true as const };
      }),
    ),
};
