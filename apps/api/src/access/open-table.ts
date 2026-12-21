/**
 * What every way into a table asks before it reads or writes there: the
 * procedures, the REST API and its tools, the files of its cells, its
 * export. Each says a refusal in its own words; what is refused is decided
 * here, once.
 */
import {
  type Binding,
  effectiveTableRole,
  type Grant,
  type Permission,
} from "@anygriddb/core";
import type { Database } from "@anygriddb/db";
import type { TableRow } from "../data/engine.js";
import { findLiveTable } from "../services/rows.js";
import { granted } from "./declaration.js";

export type OpenTable = { table: TableRow; role: Grant };

/**
 * `absent`: nothing to tell the caller, as for an id that names nothing.
 * `refused`: a role there, without what is asked.
 */
export type TableRefusal = "absent" | "refused";

/**
 * The table `tableId` as `bindings` reach it for `permission`. A table in
 * the trash, or in a base in the trash, is absent; so it is to whoever
 * holds no role there. A way that reads rows (`reads`) asks `rows.read`
 * first, as it declares: every role gives it, shipped or made, so only a
 * caller with no role there is refused it. Rows that leave with the caller
 * (`takesOut`: a token, a script, a file sent) also ask `data.export`
 * (ADR 0131, §6).
 */
export async function openTable(
  db: Database,
  bindings: readonly Binding[],
  tableId: string,
  permission: Permission,
  options: { reads?: boolean; takesOut?: boolean } = {},
): Promise<OpenTable | TableRefusal> {
  const table = await findLiveTable(db, tableId);
  if (!table) return "absent";
  const role = effectiveTableRole(bindings, table.id, table.baseId);
  if (options.reads && !granted(role, "rows.read")) return "absent";
  // Asked of a caller with no role too: the walk of the ways in hears it.
  const given = granted(role, permission);
  if (role === null) return "absent";
  if (!given) return "refused";
  if (options.takesOut && !granted(role, "data.export")) return "refused";
  return { table, role };
}
