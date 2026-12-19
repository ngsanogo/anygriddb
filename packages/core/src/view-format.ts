/**
 * A view's format rules: a filter, the fields it paints, and the style
 * those fields take when the filter matches. The same evaluation runs in
 * the application, on the rows a page holds, and on the server, for a
 * public link that must not be given the rules themselves.
 */
import { z } from "zod";
import { optionColorSchema, type OptionColor } from "./field-config";
import { filterColumnNames, filterGroupSchema } from "./filter";
import { evaluateFilter, type FilterEvalContext } from "./filter-eval";
import { columnNameSchema } from "./names";
import { ceilingOf, MAX_TABLE_FIELDS } from "./limits";

const GONE_FIELD = "ag_removed";

export const FORMAT_SIZES = ["small", "normal", "large"] as const;
export type FormatSize = (typeof FORMAT_SIZES)[number];

export const MAX_FORMAT_RULES = ceilingOf("view.format_rules");

const formatStyleSchema = z
  .object({
    fill: optionColorSchema.optional(),
    bold: z.literal(true).optional(),
    italic: z.literal(true).optional(),
    size: z.enum(FORMAT_SIZES).optional(),
  })
  .strict()
  .refine(
    (style) =>
      style.fill !== undefined ||
      style.bold === true ||
      style.italic === true ||
      style.size !== undefined,
    { error: "A format rule sets a style" },
  );

const formatFieldsSchema = z.union([
  z.literal("row"),
  z.array(columnNameSchema).min(1).max(MAX_TABLE_FIELDS),
]);

export const formatRuleSchema = z
  .object({
    filter: filterGroupSchema,
    fields: formatFieldsSchema,
    style: formatStyleSchema,
    stop: z.literal(true).optional(),
  })
  .strict();

export const formatRulesSchema = z
  .array(formatRuleSchema)
  .max(MAX_FORMAT_RULES);

export type FormatStyle = z.infer<typeof formatStyleSchema>;
export type FormatRule = z.infer<typeof formatRuleSchema>;

/** Every field a format rule names, its target and its condition. */
export function formatRuleColumns(rule: FormatRule): string[] {
  const targets = rule.fields === "row" ? [] : rule.fields;
  return [...new Set([...targets, ...filterColumnNames(rule.filter)])];
}

function ruleCanApply(rule: FormatRule, context: FilterEvalContext): boolean {
  return formatRuleColumns(rule).every(
    (name) => name !== GONE_FIELD && context.kinds.has(name),
  );
}

function targets(rule: FormatRule, column: string): boolean {
  return rule.fields === "row" || rule.fields.includes(column);
}

/**
 * The style one field of a row takes: for each property, the first rule
 * that matches and sets it. A rule that says stop ends the walk after it
 * has given what it sets. A rule whose condition cannot be read, or that
 * names a field this reader does not have, paints nothing.
 */
export function resolveCellFormat(
  row: Readonly<Record<string, unknown>>,
  column: string,
  rules: readonly FormatRule[] | undefined,
  context: FilterEvalContext,
): FormatStyle | undefined {
  if (!rules || rules.length === 0) return undefined;
  const style: {
    fill?: OptionColor;
    bold?: true;
    italic?: true;
    size?: FormatSize;
  } = {};
  let any = false;
  for (const rule of rules) {
    if (!targets(rule, column) || !ruleCanApply(rule, context)) continue;
    if (evaluateFilter(rule.filter, row, context) !== true) continue;
    if (style.fill === undefined && rule.style.fill !== undefined) {
      style.fill = rule.style.fill;
      any = true;
    }
    if (style.bold === undefined && rule.style.bold === true) {
      style.bold = true;
      any = true;
    }
    if (style.italic === undefined && rule.style.italic === true) {
      style.italic = true;
      any = true;
    }
    if (style.size === undefined && rule.style.size !== undefined) {
      style.size = rule.style.size;
      any = true;
    }
    if (rule.stop === true) break;
  }
  return any ? style : undefined;
}

/** The style of each named field of a row, for a link that is given no rule. */
export function rowFormats(
  row: Readonly<Record<string, unknown>>,
  columns: readonly string[],
  rules: readonly FormatRule[] | undefined,
  context: FilterEvalContext,
): Record<string, FormatStyle> | undefined {
  if (!rules || rules.length === 0) return undefined;
  const painted: Record<string, FormatStyle> = {};
  for (const column of columns) {
    const style = resolveCellFormat(row, column, rules, context);
    if (style) painted[column] = style;
  }
  return Object.keys(painted).length > 0 ? painted : undefined;
}

/** Rules a reader may be shown: none that names a field hidden from them. */
export function formatRulesForReader(
  rules: readonly FormatRule[] | undefined,
  hidden: ReadonlySet<string>,
): FormatRule[] | undefined {
  if (!rules) return undefined;
  const kept = rules.filter((rule) =>
    formatRuleColumns(rule).every((name) => !hidden.has(name)),
  );
  return kept.length > 0 ? kept : undefined;
}
