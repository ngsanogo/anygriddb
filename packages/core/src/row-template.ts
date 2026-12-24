/**
 * What a new row of a table may start from (ADR 0228): a name, and the
 * values it puts in some fields.
 */
import { z } from "zod";
import {
  assertCellValue,
  type CellColumn,
  type CellValue,
  cellValueSchema,
} from "./cell-values";
import { AppError } from "./errors";
import { newOptionNames, type OptionRename } from "./field-config";
import { isRelationType } from "./field-types";
import { ceilingOf } from "./limits";
import { columnNameSchema, labelSchema } from "./names";
import { isBlankCell } from "./schemas";

export const MAX_ROW_TEMPLATES = ceilingOf("table.row_templates");

export const rowTemplateValuesSchema = z.record(
  columnNameSchema,
  cellValueSchema,
);
export type RowTemplateValues = z.infer<typeof rowTemplateValuesSchema>;

export const listRowTemplatesInputSchema = z.object({ tableId: z.uuid() });

export const createRowTemplateInputSchema = z.object({
  tableId: z.uuid(),
  name: labelSchema,
  values: rowTemplateValuesSchema,
});

export const updateRowTemplateInputSchema = z.object({
  templateId: z.uuid(),
  name: labelSchema.optional(),
  /** All its values; those of fields hidden from who writes it are kept. */
  values: rowTemplateValuesSchema.optional(),
});

export const deleteRowTemplateInputSchema = z.object({
  templateId: z.uuid(),
});

/**
 * Whether a template may fill a field. A link belongs to a row that exists,
 * and a file to the cell that holds it: a template keeps neither.
 */
export function isTemplateField(column: CellColumn): boolean {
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
 * The values the fields of now take, the others left out: a field is deleted,
 * hidden or converted, and an option goes, after a template was written.
 */
export function templateValuesTaken(
  columns: readonly (CellColumn & { name: string })[],
  values: Readonly<Record<string, unknown>>,
): RowTemplateValues {
  const taken: RowTemplateValues = {};
  for (const column of columns) {
    if (!Object.hasOwn(values, column.name) || !isTemplateField(column)) {
      continue;
    }
    const value = values[column.name];
    if (isBlankCell(value)) continue;
    try {
      assertCellValue(column, value);
    } catch {
      continue;
    }
    taken[column.name] = value as CellValue;
  }
  return taken;
}

/**
 * What a template puts in a field of options once they are renamed, as the
 * rows' own values are; two that become one stay once.
 */
export function templateOptionRenamed(
  value: CellValue,
  renames: readonly OptionRename[],
): CellValue {
  const names = newOptionNames(renames);
  const renamed = (option: string) => names.get(option) ?? option;
  if (typeof value === "string") return renamed(value);
  if (Array.isArray(value)) return [...new Set(value.map(renamed))];
  return value;
}

/**
 * The values someone writes in a template, each checked as a cell's would
 * be. Blank ones are left out: a new row's field is empty by itself.
 */
export function assertTemplateValues(
  columns: readonly (CellColumn & { name: string })[],
  values: RowTemplateValues,
): RowTemplateValues {
  const byName = new Map(columns.map((column) => [column.name, column]));
  const kept = Object.entries(values).filter(([name, value]) => {
    const column = byName.get(name);
    if (!column) throw new AppError("unknown_column", name);
    if (isBlankCell(value)) return false;
    if (column.fieldType === "attachment") {
      throw new AppError("invalid_attachment", name);
    }
    assertCellValue(column, value);
    return true;
  });
  return Object.fromEntries(kept);
}
