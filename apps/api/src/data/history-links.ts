import {
  type EngineCatalog,
  MAX_READ_LIMIT,
  ownValue,
  readLongList,
} from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { rowTitles } from "./rows.js";

/** The ids one side of a change of links names: one row, or a list. */
export function linkedIds(side: unknown): string[] {
  const long = readLongList(side);
  const named = long ? [...long.removed, ...long.added] : [side].flat();
  return named.filter((id): id is string => typeof id === "string");
}

/** One field's value on a side of a change, where that side holds fields. */
function sideOf(value: unknown, field: string): unknown {
  return value && typeof value === "object" && !Array.isArray(value)
    ? ownValue(value as Record<string, unknown>, field)
    : undefined;
}

/**
 * The titles of the rows that a page of a row's history links or unlinks, by
 * their ids: one read per linked table, through the reader's own rules. A
 * row deleted since, or that they may not read, is not among them. `events`
 * are as the reader sees them, without the fields hidden from them.
 */
export async function historyTitles(
  db: Database,
  engine: EngineCatalog,
  events: ReadonlyArray<{ oldValue: unknown; newValue: unknown }>,
): Promise<Record<string, string>> {
  const named = new Map<string, Set<string>>();
  for (const { name, relation } of engine.table.columns) {
    if (!relation || !engine.readable(relation.targetTableId)) continue;
    const ids = named.get(relation.targetTableId) ?? new Set();
    for (const event of events) {
      for (const side of [event.oldValue, event.newValue]) {
        for (const id of linkedIds(sideOf(side, name))) ids.add(id);
      }
    }
    named.set(relation.targetTableId, ids);
  }
  const titles = await Promise.all(
    [...named].map(async ([tableId, ids]) => {
      const table = engine.tables.get(tableId);
      if (!table || table.external) return [];
      // What a page names past one read's rows stays counted.
      const asked = [...ids].slice(0, MAX_READ_LIMIT);
      return [...(await rowTitles(db, { ...engine, table }, asked))];
    }),
  );
  return Object.fromEntries(titles.flat());
}
