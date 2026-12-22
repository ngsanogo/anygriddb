import {
  attributeOf,
  awaitsValue,
  DATE_MODES,
  filterNumber,
  isFilterGroup,
  readCellValue,
  WITHIN_MODES,
  type FilterCondition,
  type FilterGroup,
  type FilterOperator,
  type FilterValue,
  type Locale,
} from "@tableurdb/core";
import { editableNumber, readingIn } from "../../lib/cell-reading";
import { durationFormatOf } from "../../lib/format";
import type { CatalogColumn } from "../../lib/types";
import { durationText } from "../fields/field-editing";

/** The field type a condition's number is typed as: its field's own writing. */
export function typedAs(column: CatalogColumn): "duration" | "number" {
  return durationFormatOf(column) === undefined ? "number" : "duration";
}

/**
 * A number typed in a condition, as the filter keeps it: the exact decimal
 * the reader's language writes, or the seconds of a duration. Undefined
 * for a text that is neither. `11,` is 11, on its way to `11,5`.
 */
export function typedFilterNumber(
  text: string,
  column: CatalogColumn,
  locale: Locale,
): string | undefined {
  const reading = readCellValue(
    { fieldType: typedAs(column), config: {} },
    text.trim().replace(/[.,]$/, ""),
    readingIn(locale),
  );
  return "value" in reading ? filterNumber(reading.value) : undefined;
}

/** A condition's number as its field writes it, to read and to type again. */
export function filterNumberText(
  value: string | number,
  column: CatalogColumn,
  locale: Locale,
): string {
  const number = filterNumber(value);
  if (number === undefined) return String(value);
  return typedAs(column) === "duration"
    ? durationText(Number(number))
    : editableNumber(number, locale);
}

/** A condition's value, its numbers as their field writes them. */
export function shownFilterValue(
  value: FilterValue | undefined,
  column: CatalogColumn | undefined,
  locale: Locale,
): FilterValue | undefined {
  if (column?.kind !== "number") return value;
  const shown = (item: string | number) =>
    item === "" ? "" : filterNumberText(item, column, locale);
  if (Array.isArray(value)) return value.map(shown);
  return typeof value === "string" || typeof value === "number"
    ? shown(value)
    : value;
}

/** The first condition whose number cannot be read: its field's name. */
export function unreadNumber(
  group: FilterGroup,
  columns: readonly CatalogColumn[],
): string | undefined {
  for (const node of group.conditions) {
    if (isFilterGroup(node)) {
      const inner = unreadNumber(node, columns);
      if (inner !== undefined) return inner;
      continue;
    }
    const kind = columns.find((column) => column.name === node.column)?.kind;
    if (kind !== "number" || awaitsValue(node)) continue;
    const ends = Array.isArray(node.value) ? node.value : [node.value];
    if (ends.some((end) => end !== "" && filterNumber(end) === undefined)) {
      return node.column;
    }
  }
  return undefined;
}

/**
 * The filter that is applied: without the conditions left blank, nor the
 * groups they leave empty, which would count as filters and keep every
 * row. Null when nothing is left.
 */
export function appliedFilter(group: FilterGroup): FilterGroup | null {
  const conditions = group.conditions.flatMap((node): (typeof node)[] => {
    if (!isFilterGroup(node)) return awaitsValue(node) ? [] : [node];
    const inner = appliedFilter(node);
    return inner ? [inner] : [];
  });
  return conditions.length > 0 ? { ...group, conditions } : null;
}

/** How many conditions filter: one still waiting for its value does not. */
export function countApplied(group: FilterGroup | undefined): number {
  if (!group) return 0;
  return group.conditions.reduce(
    (total, node) =>
      total +
      (isFilterGroup(node) ? countApplied(node) : awaitsValue(node) ? 0 : 1),
    0,
  );
}

/** The operators that compare with one of a field's choices, or several. */
const CHOOSING: ReadonlySet<FilterOperator> = new Set([
  "is",
  "is_not",
  "is_any_of",
  "is_none_of",
]);

/**
 * The value a condition keeps when its operator changes: what was typed or
 * chosen, wherever the new operator takes the same kind of value. Undefined
 * where it takes another: the condition starts again.
 */
export function carriedValue(
  column: CatalogColumn,
  condition: FilterCondition,
  op: FilterOperator,
  /** What the new operator starts with. */
  fresh: FilterValue | undefined,
): FilterValue | undefined {
  const { value } = condition;
  if (value === undefined || value === null || fresh === undefined) {
    return undefined;
  }
  // The reader's attribute goes with few operators, which say so themselves.
  if (attributeOf(value) !== undefined) return undefined;
  if (typeof fresh === "boolean") {
    return typeof value === "boolean" ? value : undefined;
  }
  if (typeof fresh === "object" && !Array.isArray(fresh)) {
    if (typeof value !== "object" || Array.isArray(value)) return undefined;
    if (!("mode" in value)) return undefined;
    const modes: readonly string[] =
      op === "is_within" ? WITHIN_MODES : DATE_MODES;
    return modes.includes(value.mode) ? value : undefined;
  }
  if (op === "is_between" || condition.op === "is_between") {
    return op === condition.op ? value : undefined;
  }
  // A text typed for "contains" is none of a field's choices.
  const chosen =
    column.fieldType === "single_select" || column.fieldType === "row_state";
  if (chosen && CHOOSING.has(op) !== CHOOSING.has(condition.op)) {
    return undefined;
  }
  if (Array.isArray(fresh)) {
    if (Array.isArray(value)) return value;
    return typeof value === "string" && value !== "" ? [value] : undefined;
  }
  // People are chosen from a list, for one as for several.
  if (column.kind === "user") return value;
  if (Array.isArray(value)) return value.length === 1 ? value[0] : undefined;
  return typeof value === "string" || typeof value === "number"
    ? value
    : undefined;
}

/** A value as text, whatever order its keys were written in. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort((a, b) => a.localeCompare(b));
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/**
 * Whether two filters say the same, however each was read or built: the
 * one a page applied and the one its view gives back once it is stored.
 */
export function sameFilter(
  a: FilterGroup | undefined,
  b: FilterGroup | undefined,
): boolean {
  return a === b || canonical(a ?? null) === canonical(b ?? null);
}

const NO_CONDITION: FilterGroup = { conjunction: "and", conditions: [] };

/**
 * The filter being written once its view's is read again: kept while the
 * saved filter says the same, the saved one when it says something else.
 */
export function draftAfter(
  draft: FilterGroup,
  before: FilterGroup | undefined,
  saved: FilterGroup | undefined,
): FilterGroup {
  return sameFilter(before, saved) ? draft : (saved ?? NO_CONDITION);
}
