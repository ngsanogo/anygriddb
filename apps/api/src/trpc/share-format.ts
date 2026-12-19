import {
  describeColumns,
  formatRuleColumns,
  rowFormats,
  rowHidden,
  type EngineCatalog,
  type FilterKind,
  type FormatRule,
  type FormatStyle,
} from "@anygriddb/core";
import type { RowRecord } from "../data/rows.js";

export const ROW_FORMAT = "ag_format";

/**
 * Styles a public link may show: computed here, so the link is never given
 * the rules. A rule that names a field the link does not show paints
 * nothing.
 */
export function paintedShareRows(
  rows: readonly RowRecord[],
  engine: EngineCatalog,
  fields: readonly string[],
  rules: readonly FormatRule[] | undefined,
  timeZone: string,
): RowRecord[] {
  if (!rules || rules.length === 0) return [...rows];
  const shown = new Set(fields);
  const usable = rules.filter((rule) =>
    formatRuleColumns(rule).every((name) => shown.has(name)),
  );
  if (usable.length === 0) return [...rows];
  const kinds = new Map<string, FilterKind>(
    describeColumns(engine).map((column) => [column.name, column.kind]),
  );
  const context = { kinds, timeZone };
  return rows.map((row) => {
    const visible = fields.filter((name) => !rowHidden(row, name));
    const painted = rowFormats(row, visible, usable, context);
    return painted ? { ...row, [ROW_FORMAT]: painted } : row;
  });
}

export function shownFormat(
  value: unknown,
  fields: readonly string[],
): Record<string, FormatStyle> | undefined {
  if (!value || typeof value !== "object") return undefined;
  const kept = Object.fromEntries(
    Object.entries(value as Record<string, FormatStyle>).filter(([name]) =>
      fields.includes(name),
    ),
  );
  return Object.keys(kept).length > 0 ? kept : undefined;
}
