/**
 * What an empty view says. A table with no row yet says how to start, to
 * those who can start it, or that it has none, to those who can only
 * read; a view whose filters or search leave nothing says so, rather than
 * looking like an empty table. A grouped grid with no search keeps its
 * groups' sheet.
 */
export function emptyTableHint(input: {
  total: number;
  loading: boolean;
  /** The rows could not be read: the view says so, not that it is empty. */
  failed?: boolean;
  grouped: boolean;
  searched: boolean;
  filtered: boolean;
  canAdd: boolean;
  canImport: boolean;
}): "start" | "empty" | "nothing-matches" | null {
  if (input.loading || input.failed || input.total > 0) return null;
  if (input.searched || input.filtered) return "nothing-matches";
  if (input.grouped) return null;
  if (input.canAdd || input.canImport) return "start";
  return "empty";
}

/** Where a first row is added, so the hint can point to it. */
export type EmptyStartPlace = "line-above" | "add-row" | "add-card";
