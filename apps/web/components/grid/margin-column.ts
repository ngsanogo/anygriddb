/**
 * The column whose right rule is drawn as the ledger's red margin: where
 * what stays put ends and what scrolls begins. The last frozen column, or
 * the row gutter (-1) when no column is frozen.
 */
export function marginColumn(frozenCount: number): number {
  return frozenCount > 0 ? frozenCount - 1 : -1;
}

/**
 * Width of the row gutter: a row's number, its mark (a lock, a warning),
 * and the button that opens it. The last row's number is the longest, and
 * every row keeps its room, so that the columns stay aligned.
 */
export function gutterWidth(total: number): number {
  return 64 + 8 * String(Math.max(total, 1)).length;
}

/** Width of the column past the last field, the one that adds a field. */
export const ADD_FIELD_WIDTH = 48;
