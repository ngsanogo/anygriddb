import { rowHidden } from "@anygriddb/core";
import type { CatalogColumn, RowItem } from "../../lib/types";
import { isEditableColumn } from "../grid/grid-clipboard";
import { isEditableLink } from "../grid/grid-links";
import { rowLets } from "../record/row-status-model";
import type { TableContextValue } from "./table-context";

/**
 * Whether a field takes changes on some row of its table. The server says so
 * field by field (`access`): what its rules let the reader change, what an
 * administrator enabled on a client's table, what AnyGridDB keeps beside it.
 */
export function fieldTakesChanges(column: CatalogColumn): boolean {
  return isEditableColumn(column) || isEditableLink(column);
}

/**
 * Whether a person who may write rows may change this field of this row:
 * the field takes changes, the reader sees it on this row (ADR 0144), and
 * the row's state lets it change (ADR 0124, 0137). The one answer of every
 * screen, to a key, a click or a card carried elsewhere.
 */
export function cellLets(
  row: RowItem,
  column: CatalogColumn,
  states: TableContextValue["states"],
): boolean {
  return (
    fieldTakesChanges(column) &&
    !rowHidden(row, column.name) &&
    rowLets(row, states, { fields: [column.name] })
  );
}
