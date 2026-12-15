import {
  AppError,
  effectiveTableRole,
  type EngineCatalog,
  type FieldType,
  ownValue,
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

const LABEL_CHARS = 160;

export type FindHit = {
  tableId: string;
  tableName: string;
  rowId: string;
  label: string;
};

export type FindPage = {
  hits: FindHit[];
  /** The base was not read to the end, or a table held more rows. */
  more: boolean;
};

/**
 * Rows of one base whose stored fields hold `search`, among the tables
 * this reader may read. Each table is the grid's own read, so a field or
 * a row they cannot see stays out. At most `limit` hits, from the first
 * tables in the base's order, a few rows each.
 */
export async function findInBase(
  db: Database,
  reader: Reader,
  baseId: string,
  search: string,
  limit: number,
  budget?: ReadBudget,
): Promise<FindPage> {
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
  const readable = tables.filter((table) =>
    roleGrants(
      effectiveTableRole(reader.bindings, table.id, baseId),
      "rows.read",
    ),
  );
  const scanned = readable.slice(0, limit);
  if (scanned.length === 0) return { hits: [], more: false };
  const { engineOf } = await readerEngines(
    db,
    scanned.map((table) => table.id),
    reader,
  );
  const hits: FindHit[] = [];
  let more = scanned.length < readable.length;
  let index = 0;
  for (; index < scanned.length && hits.length < limit; index += 1) {
    const table = scanned[index];
    if (!table) continue;
    const engine = engineOf(table.id);
    const names =
      visibleFields(
        engine,
        engine.table.columns
          .filter((column) => SEARCHED.has(column.fieldType))
          .map((column) => column.name),
      ) ?? [];
    if (names.length === 0) continue;
    const take = Math.min(PER_TABLE, limit - hits.length);
    let rows: RowRecord[];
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
      rows = page.rows;
    } catch (error) {
      // One table that cannot be read (a source that does not answer)
      // leaves the others. Anything else is a fault of this request.
      if (!(error instanceof AppError)) throw error;
      more = true;
      continue;
    }
    if (rows.length > take) more = true;
    const label = labelColumn(engine, names);
    for (const row of rows.slice(0, take)) {
      hits.push({
        tableId: table.id,
        tableName: table.name,
        rowId: row.id,
        label: clip(rowLabel(row, label, names)),
      });
    }
  }
  if (index < scanned.length) more = true;
  return { hits, more };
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
