/** A table the catalog lists, with the folder it sits in. */
export type HeldTable = {
  id: string;
  name: string;
  folderId: string | null;
};

/** A folder the catalog lists, in the order the base gives them. */
export type HeldFolder = {
  id: string;
  name: string;
  position: number;
};

/** Tables of a base, unfiled first, then each folder that holds any. */
export type TableGroup<T extends HeldTable> = {
  folder: HeldFolder | null;
  tables: T[];
};

/**
 * The tables of a base as its pages list them: those outside a folder,
 * then each folder in its place, with the tables it holds. An empty
 * folder is left out: a page of reading has nothing to do with one.
 */
export function groupedTables<T extends HeldTable>(
  folders: readonly HeldFolder[],
  tables: readonly T[],
): TableGroup<T>[] {
  const byFolder = new Map<string | null, T[]>();
  for (const table of tables) {
    const held = byFolder.get(table.folderId);
    if (held) held.push(table);
    else byFolder.set(table.folderId, [table]);
  }
  const groups: TableGroup<T>[] = [];
  const loose = byFolder.get(null);
  if (loose && loose.length > 0) groups.push({ folder: null, tables: loose });
  const ordered = [...folders].sort(
    (left, right) =>
      left.position - right.position || left.name.localeCompare(right.name),
  );
  for (const folder of ordered) {
    const held = byFolder.get(folder.id);
    if (held && held.length > 0) groups.push({ folder, tables: held });
  }
  return groups;
}

/** How many tables a base's line on the home or a workspace lists. */
export const TABLES_ON_A_LINE = 8;

/**
 * The first tables of a grouped list, folders kept, and how many were
 * left out: a base of many tables would otherwise fill the page.
 */
export function tablesOnALine<T extends HeldTable>(
  groups: readonly TableGroup<T>[],
  limit = TABLES_ON_A_LINE,
): { groups: TableGroup<T>[]; more: number } {
  let left = limit;
  let total = 0;
  const shown: TableGroup<T>[] = [];
  for (const group of groups) {
    total += group.tables.length;
    if (left <= 0) continue;
    const tables = group.tables.slice(0, left);
    left -= tables.length;
    if (tables.length > 0) shown.push({ folder: group.folder, tables });
  }
  return { groups: shown, more: Math.max(0, total - limit) };
}
