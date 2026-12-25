/**
 * Values of a row's fields kept beside its table, by field: what a template
 * of new rows puts in them (ADR 0228), what someone proposes for them (ADR
 * 0237). They are not in a row, so what a row's own values follow (a field
 * deleted, an option renamed) is asked of them apart, in one place.
 */
import { z } from "zod";
import {
  assertCellValue,
  type CellColumn,
  type CellValue,
  cellValueSchema,
} from "./cell-values";
import { newOptionNames, type OptionRename } from "./field-config";
import { isRelationType } from "./field-types";
import { columnNameSchema } from "./names";

export const keptValuesSchema = z.record(columnNameSchema, cellValueSchema);
export type KeptValues = z.infer<typeof keptValuesSchema>;

/**
 * Whether a value of this field can be kept apart from a row. A link is set
 * between two rows that exist, and a file is sent to the cell that holds it:
 * neither is a value to keep until it is used.
 */
export function canKeepValue(column: CellColumn): boolean {
  if (isRelationType(column.fieldType) || column.fieldType === "attachment") {
    return false;
  }
  try {
    assertCellValue(column, null);
    return true;
  } catch {
    // Computed, or written by TableurDB itself.
    return false;
  }
}

/**
 * What is kept for a field of options once they are renamed, as the rows'
 * own values are; two that become one stay once.
 */
export function keptOptionRenamed(
  value: CellValue,
  renames: readonly OptionRename[],
): CellValue {
  const names = newOptionNames(renames);
  const renamed = (option: string) => names.get(option) ?? option;
  if (typeof value === "string") return renamed(value);
  if (Array.isArray(value)) return [...new Set(value.map(renamed))];
  return value;
}
