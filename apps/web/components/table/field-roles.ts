import { isWritableType } from "@anygriddb/core";
import type { CatalogColumn } from "../../lib/types";

/**
 * What a field can do on a screen beyond being shown, where only a screen
 * asks: whether rows are sorted, grouped or stacked by it is core's
 * (`field-roles.ts` there), which the server reads too.
 */

/**
 * The field can be duplicated. A formula stores nothing, so any table takes
 * its copy; a field that stores values needs a table that can keep them.
 */
export function canDuplicate(
  column: CatalogColumn,
  tableKeepsValues: boolean,
): boolean {
  return (
    column.fieldType === "formula" ||
    (tableKeepsValues && isWritableType(column.fieldType))
  );
}

/**
 * A date a view may write when a row is carried to other days: one the
 * row holds, not one the table works out. A field that keeps a time says
 * so, and a move keeps the hour.
 */
export function writtenDate(
  column: CatalogColumn | undefined,
): { name: string; withTime: boolean } | undefined {
  if (column?.fieldType !== "date" && column?.fieldType !== "datetime") {
    return undefined;
  }
  return { name: column.name, withTime: column.kind === "datetime" };
}
