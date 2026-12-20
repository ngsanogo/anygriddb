/**
 * Where the app opens a row, for what is sent out of it: a message, a
 * notice, a calendar. A client's key is any text, encoded here.
 */
export function rowAddress(
  origin: string,
  table: { id: string; baseId: string },
  rowId: string,
): string {
  return `${origin}/b/${table.baseId}/t/${table.id}?row=${encodeURIComponent(rowId)}`;
}
