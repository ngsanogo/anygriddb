import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTRPC } from "../../lib/trpc";
import type { RowItem } from "../../lib/types";

/** A row id no table has: a disabled query still needs valid input. */
const NO_ROW = "00000000-0000-4000-8000-000000000000";

/**
 * The row open in the side panel, and the rows before and after it in
 * the view's order. A row the view has not read (one opened by its link)
 * is read by itself.
 */
export function useRecordPanel(input: {
  tableId: string;
  /** The row the page's address names: opened on arrival, and each time it changes. */
  initial: string | undefined;
  /**
   * The panel closed, or went to another row: the address no longer names
   * what it shows, and must let go of it, or asking for the same row again
   * would change nothing.
   */
  onLeaveInitial: () => void;
  rowsById: ReadonlyMap<string, RowItem>;
  /** The rows read so far, in the view's order. */
  loaded: readonly RowItem[];
}) {
  const { tableId, rowsById, loaded, initial, onLeaveInitial } = input;
  const api = useTRPC();
  const [recordId, setRecordId] = useState<string | null>(initial ?? null);
  // The table stays mounted when only `?row=` changes (the palette, a
  // notification, a link to another row of the same table).
  const [seenInitial, setSeenInitial] = useState(initial);
  if (initial !== seenInitial) {
    setSeenInitial(initial);
    if (initial) setRecordId(initial);
  }
  const show = (rowId: string | null) => {
    setRecordId(rowId);
    if (initial && rowId !== initial) onLeaveInitial();
  };
  const open = (rowId: string) => show(rowId);
  const close = () => show(null);
  const alone = useQuery({
    ...api.rows.get.queryOptions({
      tableId,
      rowIds: recordId ? [recordId] : [NO_ROW],
    }),
    enabled: Boolean(recordId) && !rowsById.has(recordId ?? ""),
  });
  const row = recordId
    ? (rowsById.get(recordId) ?? alone.data?.rows[0])
    : undefined;
  const index = row ? loaded.findIndex((item) => item.id === row.id) : -1;
  const before = index > 0 ? loaded[index - 1]?.id : undefined;
  const after =
    index >= 0 && index < loaded.length - 1 ? loaded[index + 1]?.id : undefined;
  // A link or a notification may name a row the view has not read: the
  // panel says when that read fails, or finds none.
  const askedAlone = Boolean(recordId) && !rowsById.has(recordId ?? "");
  return {
    row,
    open,
    close,
    previous: before ? () => show(before) : undefined,
    next: after ? () => show(after) : undefined,
    unread: askedAlone && alone.isError ? alone.error : undefined,
    missing:
      askedAlone &&
      !alone.isError &&
      alone.isFetched &&
      (alone.data?.rows.length ?? 0) === 0,
    waiting: askedAlone && !alone.isError && !alone.isFetched,
  };
}
