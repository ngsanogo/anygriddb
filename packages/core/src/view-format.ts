/**
 * A view's format rules: a filter, the fields it paints, and the style
 * those fields take when the filter matches. The same evaluation runs in
 * the application, on the rows a page holds, and on the server, for a
 * public link that must not be given the rules themselves.
 */
import { z } from "zod";
import { optionColorSchema } from "./field-config";
import { filterColumnNames, filterGroupSchema } from "./filter";
import { evaluateFilter, type FilterEvalContext } from "./filter-eval";
import { columnNameSchema } from "./names";
import { ceilingOf, MAX_TABLE_FIELDS } from "./limits";
import { ownValue } from "./own-value";
import { rowHidden } from "./query/read";

const FORMAT_SIZES = ["small", "normal", "large"] as const;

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

const formatRuleSchema = z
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

/**
 * The style a view's rules give a field of a row: for each property, the
 * first rule that matches and sets it. A rule that says stop ends the walk
 * once it has given what it sets. A rule whose condition reads a field the
 * context does not know paints nothing, nor is a field painted on a row
 * that hides it.
 *
 * A row's rules are evaluated once, whatever the fields asked of it: a page
 * of a thousand rows would otherwise read every condition for every cell.
 * A row is a value here: one that changes is another object.
 */
export function cellFormatter(
  rules: readonly FormatRule[] | undefined,
  context: FilterEvalContext,
): (
  row: Readonly<Record<string, unknown>>,
  column: string,
) => FormatStyle | undefined {
  const usable = (rules ?? []).filter((rule) =>
    filterColumnNames(rule.filter).every((name) => context.kinds.has(name)),
  );
  if (usable.length === 0) return () => undefined;
  const matching = new WeakMap<object, readonly FormatRule[]>();
  return (row, column) => {
    if (rowHidden(row, column)) return undefined;
    let matched = matching.get(row);
    if (!matched) {
      matched = usable.filter(
        (rule) => evaluateFilter(rule.filter, row, context) === true,
      );
      matching.set(row, matched);
    }
    return styleOf(matched, column);
  };
}

function styleOf(
  rules: readonly FormatRule[],
  column: string,
): FormatStyle | undefined {
  let style: FormatStyle | undefined;
  for (const rule of rules) {
    if (rule.fields !== "row" && !rule.fields.includes(column)) continue;
    style = { ...rule.style, ...style };
    if (rule.stop) break;
  }
  return style;
}

/**
 * The key of a row's styles on a public link: field name to style. The link
 * is given them in the place of the rules (ADR 0217).
 */
export const ROW_FORMAT = "tableurdb_format";

/** The style a public link was given for a field of a row, if any. */
export function rowFormat(
  row: Readonly<Record<string, unknown>>,
  column: string,
): FormatStyle | undefined {
  const styles = row[ROW_FORMAT];
  if (!styles || typeof styles !== "object") return undefined;
  return ownValue(styles as Record<string, FormatStyle>, column);
}
