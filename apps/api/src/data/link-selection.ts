/**
 * Which rows a link field offers and accepts: those of a shared view of
 * the linked table, or those matching a filter. The picker offers only
 * them, and a link added to another row is refused, whatever writes it:
 * the grid, a paste, the record panel, the API, a form, an automation.
 * Links already there stay when the selection changes.
 */
import {
  AppError,
  buildReadRows,
  type EngineCatalog,
  type EngineColumn,
  MAX_READ_LIMIT,
  normalizeViewConfig,
  type LinkSelection,
} from "@anygriddb/core";
import type { Database } from "@anygriddb/db";
import { readTransaction } from "./rows.js";
import {
  assertStoredFilter,
  type ViewScope,
  viewScope,
} from "./stored-filter.js";

/**
 * The filter a link field's selection applies, if any, read on the linked
 * table (`target`) for `me`, whoever picks or writes the link. A selection
 * that no longer holds keeps every row out, never none: a view that is
 * gone, personal or of another table refuses (`invalid_link_selection`),
 * and so does a filter that does not read as written (`invalid_filter`,
 * `assertStoredFilter`).
 */
export async function selectionFilter(
  db: Database,
  column: EngineColumn,
  target: EngineCatalog,
  me: string,
): Promise<ViewScope> {
  const selection = column.config.selectFrom;
  if (!selection) return {};
  if ("filter" in selection) {
    assertStoredFilter(target, selection.filter, me);
    return { filter: selection.filter, me };
  }
  const view = await db
    .selectFrom("views")
    .select(["tableId", "ownerId", "config", "viewType", "deletedAt"])
    .where("id", "=", selection.view)
    .executeTakeFirst();
  if (
    !view ||
    view.deletedAt !== null ||
    view.ownerId !== null ||
    view.tableId !== column.relation?.targetTableId
  ) {
    throw new AppError("invalid_link_selection");
  }
  return viewScope(
    target,
    {
      id: selection.view,
      config: normalizeViewConfig(view.config, view.viewType),
    },
    me,
  );
}

/**
 * Checks a selection as a link field is configured: a view shared on the
 * linked table, or a filter on its fields.
 */
export async function assertSelectionConfig(
  db: Database,
  target: EngineCatalog,
  selection: LinkSelection,
): Promise<void> {
  if ("filter" in selection) {
    buildReadRows(target, { limit: 1, filter: selection.filter });
    return;
  }
  const view = await db
    .selectFrom("views")
    .select(["tableId", "ownerId", "deletedAt"])
    .where("id", "=", selection.view)
    .executeTakeFirst();
  if (
    !view ||
    view.deletedAt !== null ||
    view.ownerId !== null ||
    view.tableId !== target.table.id
  ) {
    throw new AppError("invalid_link_selection");
  }
}

/**
 * The rows of `ids` outside a field's selection, read with the actor's
 * rights on the linked table, "me" being the actor (`me`): none when the
 * field has no selection.
 */
export async function outsideSelection(
  db: Database,
  engine: EngineCatalog,
  column: EngineColumn,
  ids: readonly string[],
  me: string,
): Promise<ReadonlySet<string>> {
  if (ids.length === 0) return new Set();
  const target = column.relation
    ? engine.tables.get(column.relation.targetTableId)
    : undefined;
  if (!target) return new Set();
  const targetEngine: EngineCatalog = { ...engine, table: target };
  const kept = await selectionFilter(db, column, targetEngine, me);
  if (!kept.filter && !kept.within) return new Set();
  const unique = [...new Set(ids)];
  const found = new Set<string>();
  for (let from = 0; from < unique.length; from += MAX_READ_LIMIT) {
    const part = unique.slice(from, from + MAX_READ_LIMIT);
    const statement = buildReadRows(targetEngine, {
      limit: part.length,
      rowIds: part,
      ...kept,
      fields: [],
    });
    const rows = await readTransaction(db, targetEngine, (run) =>
      run(statement),
    );
    for (const row of rows) found.add(String((row as { id: unknown }).id));
  }
  return new Set(unique.filter((id) => !found.has(id)));
}

/**
 * Refuses links to rows outside a field's selection (`added`: the ids not
 * linked before), "me" being the actor (`me`).
 */
export async function assertLinksInSelection(
  db: Database,
  engine: EngineCatalog,
  column: EngineColumn,
  added: readonly string[],
  me: string,
): Promise<void> {
  if ((await outsideSelection(db, engine, column, added, me)).size > 0) {
    throw new AppError("link_outside_selection", column.label);
  }
}
