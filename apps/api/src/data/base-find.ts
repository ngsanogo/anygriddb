import {
  AppError,
  effectiveTableRole,
  type EngineCatalog,
  type FieldType,
  ownValue,
  type Permission,
  roleGrants,
} from "@anygriddb/core";
import type { Database } from "@anygriddb/db";
import type { ReadBudget } from "../read-budget.js";
import { rulesOwner } from "./acting-context.js";
import { readerEngines, type Reader } from "./acl.js";
import { liveBase, liveTable } from "./live.js";
import { readPage, visibleFields, type RowRecord } from "./rows.js";

/**
 * Stored fields a base search reads. Formulas, lookups, rollups and links
 * stay with the open table: each of them widens the query, and this pass
 * reads many tables.
 */
const SEARCHED: ReadonlySet<FieldType> = new Set([
  "text",
  "long_text",
  "email",
  "url",
  "phone",
  "single_select",
  "multi_select",
  "number",
  "date",
  "datetime",
  "autonumber",
]);

/** Fields whose value can name the row when the person sees it. */
const LABEL: ReadonlySet<FieldType> = new Set([
  "text",
  "long_text",
  "email",
  "url",
  "phone",
  "single_select",
]);

/** Rows asked of one table, plus one to know whether it held more. */
const PER_TABLE = 3;

/** Tables read at once: a base of many tables is not read one by one. */
const AT_ONCE = 4;

/**
 * Past this, no other table is started: the palette waits on this answer,
 * and what was not read is said not to have been.
 */
const START_WITHIN_MS = 3_000;

/** Failures of the request itself, not of one table: they end the search. */
const ENDS_SEARCH = new Set(["request_closed", "reads_busy"]);

const LABEL_CHARS = 160;

export type FindHit = {
  tableId: string;
  tableName: string;
  rowId: string;
  label: string;
};

export type FindPage = {
  hits: FindHit[];
  /** A table read held more rows than it gave. */
  more: boolean;
  /** Tables read to the end of their search. */
  searched: number;
  /** Tables this reader may search. */
  tables: number;
};

type TableHits = {
  rows: RowRecord[];
  label: string | undefined;
  names: readonly string[];
};

/**
 * Rows of one base whose stored fields hold `search`, among the tables
 * this reader may read with every permission of `asks` (an export too,
 * for a token). Each table is the grid's own read, so a field or a row
 * they cannot see stays out. At most `limit` hits, a few rows a table,
 * from the first tables in the base's order: `limit` tables at most,
 * a few at once, none started once the search has taken its time.
 */
export async function findInBase(
  db: Database,
  reader: Reader,
  baseId: string,
  search: string,
  options: {
    limit: number;
    asks: readonly Permission[];
    budget?: ReadBudget;
    now?: () => number;
  },
): Promise<FindPage> {
  const { limit, asks, budget, now = Date.now } = options;
  const tables = await db
    .selectFrom("dataTables as t")
    .innerJoin("bases as b", "b.id", "t.baseId")
    .select(["t.id", "t.name"])
    .where("t.baseId", "=", baseId)
    .where(liveTable("t"))
    .where(liveBase("b"))
    .orderBy("t.position")
    .orderBy("t.name")
    .orderBy("t.id")
    .execute();
  const readable = tables.filter((table) => {
    const role = effectiveTableRole(reader.bindings, table.id, baseId);
    return asks.every((permission) => roleGrants(role, permission));
  });
  const page: FindPage = {
    hits: [],
    more: false,
    searched: 0,
    tables: readable.length,
  };
  const scanned = readable.slice(0, limit);
  if (scanned.length === 0) return page;
  const { engineOf } = await readerEngines(
    db,
    scanned.map((table) => table.id),
    reader,
  );
  const started = now();
  for (let from = 0; from < scanned.length; from += AT_ONCE) {
    if (page.hits.length >= limit) break;
    if (from > 0 && now() - started > START_WITHIN_MS) break;
    const wave = scanned.slice(from, from + AT_ONCE);
    const take = Math.min(PER_TABLE, limit - page.hits.length);
    const found = await Promise.all(
      wave.map((table) =>
        searchTable(db, engineOf(table.id), reader, search, take, budget),
      ),
    );
    wave.forEach((table, index) => {
      const result = found[index];
      if (result === undefined) return;
      page.searched += 1;
      if (result === null) return;
      if (result.rows.length > take) page.more = true;
      for (const row of result.rows.slice(0, take)) {
        if (page.hits.length >= limit) {
          page.more = true;
          return;
        }
        page.hits.push({
          tableId: table.id,
          tableName: table.name,
          rowId: row.id,
          label: clip(rowLabel(row, result.label, result.names)),
        });
      }
    });
  }
  return page;
}

/**
 * One table's rows that hold `search`, `take` and one more; `null` when it
 * holds no field to search, `undefined` when it could not be read (a
 * source that does not answer), which leaves the other tables.
 */
async function searchTable(
  db: Database,
  engine: EngineCatalog,
  reader: Reader,
  search: string,
  take: number,
  budget: ReadBudget | undefined,
): Promise<TableHits | null | undefined> {
  const names =
    visibleFields(
      engine,
      engine.table.columns
        .filter((column) => SEARCHED.has(column.fieldType))
        .map((column) => column.name),
    ) ?? [];
  if (names.length === 0) return null;
  try {
    const page = await readPage(
      db,
      engine,
      {
        search,
        fields: names,
        limit: take + 1,
        offset: 0,
        timeZone: "UTC",
        me: rulesOwner(reader.userId),
      },
      { total: false, groups: "none", ...(budget ? { budget } : {}) },
    );
    return { rows: page.rows, label: labelColumn(engine, names), names };
  } catch (error) {
    if (!(error instanceof AppError) || ENDS_SEARCH.has(error.code)) {
      throw error;
    }
    return undefined;
  }
}

function labelColumn(
  engine: EngineCatalog,
  names: readonly string[],
): string | undefined {
  const primary = engine.table.primaryColumn;
  if (primary && names.includes(primary)) return primary;
  return engine.table.columns.find(
    (column) => names.includes(column.name) && LABEL.has(column.fieldType),
  )?.name;
}

function rowLabel(
  row: RowRecord,
  label: string | undefined,
  names: readonly string[],
): string {
  const first = label ? textOf(ownValue(row, label)) : "";
  if (first) return first;
  for (const name of names) {
    const text = textOf(ownValue(row, name));
    if (text) return text;
  }
  return row.id;
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (!Array.isArray(value)) return "";
  return value
    .map((item) => textOf(item))
    .filter((item) => item.length > 0)
    .join(", ");
}

function clip(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > LABEL_CHARS
    ? `${clean.slice(0, LABEL_CHARS - 1)}…`
    : clean;
}
