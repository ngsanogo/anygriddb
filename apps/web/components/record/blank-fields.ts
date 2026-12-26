import {
  isBlankCell,
  ownValue,
  rowHidden,
  type StatusTransition,
} from "@tableurdb/core";
import type { CatalogColumn, RowItem } from "../../lib/types";

/**
 * The fields a step wants filled and this row holds nothing in, by their
 * names. One the row was read without, or that its reader is not shown on
 * it, is left to the server: the page does not know what it holds.
 */
export function blankFields(
  row: RowItem,
  transition: Pick<StatusTransition, "requireFields">,
  columns: readonly CatalogColumn[],
): string[] {
  return transition.requireFields.flatMap((name) => {
    const column = columns.find((item) => item.name === name);
    return column &&
      Object.hasOwn(row, name) &&
      !rowHidden(row, name) &&
      isBlankCell(ownValue(row, name))
      ? [column.label]
      : [];
  });
}
