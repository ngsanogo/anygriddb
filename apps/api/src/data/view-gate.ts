/**
 * A reader limited to some shared views (ADR 0210). A read with no view
 * uses the first of them. A personal view stays, and cannot show a row
 * or a field none of those views show. A write with no view uses the first.
 */
import {
  AppError,
  hiddenByEveryView,
  normalizeViewConfig,
  viewAllowance,
  widestViewFilter,
  type Binding,
  type FilterGroup,
  type ViewConfig,
} from "@anygriddb/core";
import type { Database, ViewType } from "@anygriddb/db";
import { liveView } from "./live.js";

export type ViewGate = {
  /** The view the read uses. The one asked, or the first allowed. */
  viewId: string | undefined;
  /** A list binds this reader: the view's hidden fields stay out. */
  limited: boolean;
  /** Rows a personal view may still show. */
  floor?: FilterGroup;
  /** Fields every allowed view hides, under a personal view. */
  hidden?: ReadonlySet<string>;
};

type Shared = {
  id: string;
  config: unknown;
  viewType: ViewType;
};

function configured(view: Shared): ViewConfig {
  return normalizeViewConfig(view.config, view.viewType);
}

async function sharedViews(
  db: Pick<Database, "selectFrom">,
  tableId: string,
  ids: readonly string[],
): Promise<Shared[]> {
  if (ids.length === 0) return [];
  return db
    .selectFrom("views")
    .select(["id", "config", "viewType"])
    .where("tableId", "=", tableId)
    .where("ownerId", "is", null)
    .where("id", "in", [...ids])
    .where(liveView())
    .orderBy("position", "asc")
    .orderBy("createdAt", "asc")
    .execute();
}

/**
 * The view a limited reader actually reads. Unchanged when no list binds
 * them. `ignore` refuses to drop the view's filter while a list binds them.
 */
export async function resolveViewGate(
  db: Pick<Database, "selectFrom">,
  bindings: readonly Binding[],
  table: { id: string; baseId: string },
  userId: string,
  viewId: string | undefined,
  ignore = false,
): Promise<ViewGate> {
  const allowed = viewAllowance(bindings, table.id, table.baseId);
  if (allowed === null) return { viewId, limited: false };
  if (ignore) throw new AppError("invalid_view");
  const shared = await sharedViews(db, table.id, allowed);
  if (shared.length === 0) throw new AppError("invalid_view");
  const first = shared[0];
  if (!first) throw new AppError("invalid_view");
  if (viewId === undefined || shared.some((view) => view.id === viewId)) {
    return { viewId: viewId ?? first.id, limited: true };
  }
  const asked = await db
    .selectFrom("views")
    .select(["id", "tableId", "ownerId"])
    .where("id", "=", viewId)
    .where(liveView())
    .executeTakeFirst();
  if (!asked || asked.tableId !== table.id || asked.ownerId !== userId) {
    throw new AppError("invalid_view");
  }
  const configs = shared.map(configured);
  return {
    viewId,
    limited: true,
    floor: widestViewFilter(configs.map((config) => config.filter)),
    hidden: hiddenByEveryView(configs),
  };
}

/** The first allowed view, as a write that names none. Null: no list. */
export async function viewWriteLimit(
  db: Pick<Database, "selectFrom">,
  bindings: readonly Binding[],
  table: { id: string; baseId: string },
): Promise<{
  filter: FilterGroup | undefined;
  hidden: ReadonlySet<string>;
} | null> {
  const allowed = viewAllowance(bindings, table.id, table.baseId);
  if (allowed === null) return null;
  const shared = await sharedViews(db, table.id, allowed);
  const first = shared[0];
  if (!first) throw new AppError("invalid_view");
  const config = configured(first);
  return {
    filter: config.filter,
    hidden: new Set(config.hiddenFields ?? []),
  };
}
