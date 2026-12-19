import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTRPC } from "../../lib/trpc";
import type { RowItem } from "../../lib/types";
import type { RowsState } from "../grid/use-rows";

/** A row id no table has: a disabled query still needs valid input. */
const NO_ROW = "00000000-0000-4000-8000-000000000000";

/** A comment being written: its text, and the one it answers. */
export type CommentDraft = { body: string; replyTo: string | null };

const NO_COMMENT: CommentDraft = { body: "", replyTo: null };

/**
 * Where the row before (`-1`) or after (`1`) this one stands in the view,
 * read yet or not; undefined past the view's ends, and for a row the view
 * has not read, whose place is not known.
 */
export function neighbourPlace(
  rows: Pick<RowsState, "indexOfRow" | "rowAt" | "total">,
  rowId: string,
  step: -1 | 1,
): number | undefined {
  const index = rows.indexOfRow(rowId);
  if (index === undefined) return undefined;
  const place = index + step;
  if (place < 0) return undefined;
  // A large client table's total may be an estimate, short of its rows.
  return place < rows.total || rows.rowAt(place) ? place : undefined;
}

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
  rows: RowsState;
}) {
  const { tableId, rowsById, rows, initial, onLeaveInitial } = input;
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
  // The row beside is read when it is asked for, if the view has not read
  // it: the rows read have gaps, and the next of them may be far below.
  const beside = (step: -1 | 1) => {
    const place = row ? neighbourPlace(rows, row.id, step) : undefined;
    if (place === undefined) return undefined;
    const read = rows.rowAt(place);
    if (read) return () => show(read.id);
    return () =>
      void rows.waitFor(place, place).then(() => {
        const next = rows.rowAt(place)?.id;
        if (!next) return;
        // Not over another row, or a panel, the person closed meanwhile.
        setRecordId((now) => (now === recordId ? next : now));
        if (initial && next !== initial) onLeaveInitial();
      });
  };
  // What is being written on a row stays that row's, found again when the
  // panel comes back to it.
  const [comments, setComments] = useState<
    Readonly<Record<string, CommentDraft>>
  >({});
  // A link or a notification may name a row the view has not read: the
  // panel says when that read fails, or finds none.
  const askedAlone = Boolean(recordId) && !rowsById.has(recordId ?? "");
  return {
    row,
    open,
    close,
    previous: beside(-1),
    next: beside(1),
    commentDraft: comments[recordId ?? ""] ?? NO_COMMENT,
    onCommentDraft: (rowId: string, draft: CommentDraft) =>
      setComments((all) => ({ ...all, [rowId]: draft })),
    unread: askedAlone && alone.isError ? alone.error : undefined,
    missing:
      askedAlone &&
      !alone.isError &&
      alone.isFetched &&
      (alone.data?.rows.length ?? 0) === 0,
    waiting: askedAlone && !alone.isError && !alone.isFetched,
  };
}
