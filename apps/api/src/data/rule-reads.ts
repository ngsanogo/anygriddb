import {
  AppError,
  type Binding,
  filterColumnNames,
  PERMISSIONS,
  tableRules,
} from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import type { CatalogRows } from "./engine.js";
import { dependents, loadBaseRows, ownColumns } from "./schema-ops.js";

/** What, in a change of a field, changes how its values are worked out. */
const DEFINING = [
  "fieldType",
  "config",
  "formulaSource",
  "optionRenames",
] as const;

type FieldChange = { name: string } & Partial<
  Record<(typeof DEFINING)[number], unknown>
>;

/**
 * Refuses to change how a field's values are worked out to someone whose
 * rules read it, or read a field worked out from it, here or through a
 * link: the rows they reach, or those a field is shown or written on,
 * would follow the change, and let them past the rule. Whoever no rule
 * keeps changes it; its name, description and checks change as before.
 */
export async function assertRulesHold(
  db: Database,
  bindings: readonly Binding[],
  table: { id: string; baseId: string },
  change: FieldChange,
): Promise<void> {
  if (DEFINING.every((key) => change[key] === undefined)) return;
  const rows = await loadBaseRows(db, table.baseId);
  const column = ownColumns(rows, table.id).find(
    (item) => item.name === change.name,
  );
  // A name the table does not have is said by the change itself.
  if (!column) return;
  const reached = [column];
  for (let at = 0; at < reached.length; at += 1) {
    const from = reached[at];
    if (!from) continue;
    for (const next of dependents(rows, from.tableId, from)) {
      if (!reached.some((item) => item.id === next.id)) reached.push(next);
    }
  }
  const read = new Map<string, ReadonlySet<string>>();
  for (const item of reached) {
    const names =
      read.get(item.tableId) ??
      rulesRead(rows, bindings, item.tableId, table.baseId);
    read.set(item.tableId, names);
    if (names.has(item.name)) throw new AppError("field_in_rule");
  }
}

/**
 * The fields someone's rules on a table read, whatever act they bound: the
 * rows each reaches, and those it shows each field on. The rows a field is
 * written on are among those (whoever writes rows reads them), by the same
 * filters.
 */
function rulesRead(
  rows: CatalogRows,
  bindings: readonly Binding[],
  tableId: string,
  baseId: string,
): ReadonlySet<string> {
  const rules = tableRules(bindings, tableId, baseId);
  if (!rules) return new Set();
  const fields = ownColumns(rows, tableId).map((item) => item.name);
  return new Set(
    [
      ...PERMISSIONS.map((act) => rules.rows(act)),
      ...fields.map((name) => rules.shownOn(name)),
    ].flatMap((filter) => (filter ? filterColumnNames(filter) : [])),
  );
}
