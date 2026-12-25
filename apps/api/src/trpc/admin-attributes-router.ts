/**
 * The attributes an instance knows of a person, and each account's values
 * (ADR 0142). Whoever gives access manages both: a value changes what its
 * holder reaches.
 */
import { AppError, attributeKeySchema } from "@tableurdb/core";
import { z } from "zod";
import {
  accountAttributes,
  accountAttributesInputSchema,
  attributeInputSchema,
  basesRuledBy,
  createAttribute,
  listAttributes,
  removeAttribute,
  setAccountAttributes,
  updateAttribute,
} from "../data/person-attributes.js";
import { tellOwnersOfRole } from "../data/role-notices.js";
import { handle } from "./guard.js";
import { t } from "./init.js";
import { asking, requireInstance, roleNoticeDeps } from "./admin-procedure.js";
import type { Context } from "./context.js";

/** Tells the owners of each base, whose rules name what changed. */
async function tellOwnersOfBases(
  ctx: Context,
  bases: ReadonlyArray<{ id: string }>,
  notice: Omit<Parameters<typeof tellOwnersOfRole>[1], "baseId">,
): Promise<void> {
  if (bases.length === 0) return;
  const deps = await roleNoticeDeps(ctx);
  for (const { id: baseId } of bases) {
    await tellOwnersOfRole(deps, { baseId, ...notice });
  }
}

export const attributesRouter = t.router({
  list: asking({ asks: ["access.grant"] }).query(({ ctx }) =>
    handle(ctx, async () => {
      await requireInstance(ctx);
      return { attributes: await listAttributes(ctx.db) };
    }),
  ),
  create: asking({ asks: ["access.grant"] })
    .input(attributeInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const admin = await requireInstance(ctx);
        await createAttribute(ctx.db, admin.id, input);
        ctx.req.log.info(
          { actor: admin.id, attribute: input.key },
          "person attribute created",
        );
        return { ok: true as const };
      }),
    ),
  update: asking({ asks: ["access.grant"] })
    .input(attributeInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const admin = await requireInstance(ctx);
        await updateAttribute(ctx.db, admin.id, input);
        return { ok: true as const };
      }),
    ),
  /** The bases whose rules name an attribute: what removing it closes. */
  ruledBases: asking({ asks: ["access.grant"] })
    .input(z.object({ key: attributeKeySchema }).strict())
    .query(({ ctx, input }) =>
      handle(ctx, async () => {
        await requireInstance(ctx);
        return { bases: await basesRuledBy(ctx.db, [input.key]) };
      }),
    ),
  /**
   * Removes an attribute. The owners of the bases whose rules name it are
   * told, as they are of a value: a condition on it keeps no row from then on.
   */
  remove: asking({ asks: ["access.grant"] })
    .input(z.object({ key: attributeKeySchema }).strict())
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const admin = await requireInstance(ctx);
        const removed = await removeAttribute(ctx.db, admin.id, input.key);
        const bases = await basesRuledBy(ctx.db, [input.key]);
        await tellOwnersOfBases(ctx, bases, {
          actorId: admin.id,
          gift: { to: "everyone", removed },
        });
        ctx.req.log.info(
          { actor: admin.id, attribute: input.key, bases: bases.length },
          "person attribute removed",
        );
        return { ok: true as const };
      }),
    ),
  /** One account's values, by attribute. */
  ofAccount: asking({ asks: ["access.grant"] })
    .input(z.object({ userId: z.uuid() }).strict())
    .query(({ ctx, input }) =>
      handle(ctx, async () => {
        await requireInstance(ctx);
        return { values: await accountAttributes(ctx.db, input.userId) };
      }),
    ),
  /**
   * Sets an account's values. They change what it reaches where a rule
   * names them, as a role does (ADR 0143): the owners of those bases are
   * told, and an administrator's own values ask a reason, as a role they
   * give themselves does (ADR 0074).
   */
  setForAccount: asking({ asks: ["access.grant"] })
    .input(accountAttributesInputSchema)
    .mutation(({ ctx, input }) =>
      handle(ctx, async () => {
        const admin = await requireInstance(ctx);
        const own = input.userId === admin.id;
        if (own && !input.reason) throw new AppError("reason_required");
        const changed = await setAccountAttributes(ctx.db, admin.id, {
          ...input,
          reason: own ? input.reason : undefined,
        });
        const bases = await basesRuledBy(
          ctx.db,
          changed.map(({ key }) => key),
          input.userId,
        );
        await tellOwnersOfBases(ctx, bases, {
          actorId: admin.id,
          gift: {
            to: "values",
            userId: input.userId,
            attributes: changed.map(({ label }) => label).join(", "),
            ...(own && input.reason ? { reason: input.reason } : {}),
          },
        });
        ctx.req.log.info(
          { actor: admin.id, target: input.userId, bases: bases.length },
          "person attributes set",
        );
        return { ok: true as const };
      }),
    ),
});
