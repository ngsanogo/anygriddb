/**
 * Where the app opens a row, for what is sent out of it: a message, a
 * notice, a calendar. A client's key is any text, encoded here.
 */
export function rowAddress(
  origin: string,
  table: { id: string; baseId: string },
  rowId: string,
  /** The tab of the row's panel to open it on: a proposal is answered there. */
  on?: "proposals",
): string {
  return `${origin}/b/${table.baseId}/t/${table.id}?row=${encodeURIComponent(rowId)}${on ? `&on=${on}` : ""}`;
}
