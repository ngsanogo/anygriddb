import { type RawBuilder, sql } from "kysely";

/**
 * How a list is ordered: by the column someone chose, the way they chose,
 * what is empty last whichever way that is; then, and when they chose
 * none, in the list's own order, which no two rows share.
 */
export function listOrder<Key extends string>(
  sort: { key: Key; dir: "asc" | "desc" } | undefined,
  columns: Readonly<Record<Key, RawBuilder<unknown>>>,
  own: RawBuilder<unknown>,
): RawBuilder<unknown> {
  if (!sort) return own;
  const way = sort.dir === "desc" ? sql`desc` : sql`asc`;
  return sql`${columns[sort.key]} ${way} nulls last, ${own}`;
}

/** The host of an address, as a list shows it: never its path or query. */
export function hostSql(column: string): RawBuilder<unknown> {
  return sql`lower(substring(${sql.ref(column)} from '^[A-Za-z]+://(?:[^/?#@]*@)?([^/?#]+)'))`;
}

/** A text to sort by, as people read it: without its case, empty as none. */
export function sortText(column: string): RawBuilder<unknown> {
  return sql`lower(nullif(${sql.ref(column)}, ''))`;
}
