/**
 * A table's own address, whatever page it is opened from. A part of an
 * address that is left out is taken from the page shown: a table opened
 * from another one's would carry that other table's view.
 */
export function tableAddress(
  baseId: string,
  tableId: string,
): { baseId: string; tableId: string; viewId: undefined } {
  return { baseId, tableId, viewId: undefined };
}
