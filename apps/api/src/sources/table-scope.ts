/**
 * What one look at a source reads. A list stops at `MAX_TABLES` and says so;
 * a search narrows it, and a table asked for by its name is read whatever
 * the list would have kept.
 */
import { ceilingOf } from "@tableurdb/core";
import type { SourceTable, TableName } from "./types.js";

/** Tables one list returns. */
const MAX_TABLES = ceilingOf("source.tables_listed");

/** One more than a list keeps: the extra row says it was cut. */
export const TABLES_READ = MAX_TABLES + 1;

/** The rows a list keeps, and whether there were more. */
export function cutTables<T>(rows: readonly T[]): {
  kept: T[];
  truncated: boolean;
} {
  return {
    kept: rows.slice(0, MAX_TABLES),
    truncated: rows.length > MAX_TABLES,
  };
}

/** Only the tables named, spelled exactly: a catalog may compare without case. */
export function exactly(
  tables: readonly SourceTable[],
  names: readonly TableName[],
): SourceTable[] {
  const wanted = new Set(names.map((item) => `${item.schema}\0${item.name}`));
  return tables.filter((table) => wanted.has(`${table.schema}\0${table.name}`));
}
