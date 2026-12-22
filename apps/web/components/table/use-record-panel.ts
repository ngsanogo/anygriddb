import { useLingui } from "@lingui/react/macro";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { useCopy } from "../../lib/clipboard";
import type { RowItem } from "../../lib/types";
import type { RowsState } from "../grid/use-rows";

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
 * is kept beside its pages, and follows what changes as they do.
 */
export function useRecordPanel(input: {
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
  const { rowsById, rows, initial, onLeaveInitial } = input;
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
  const { keep } = rows;
  useEffect(() => {
    keep(recordId);
  }, [keep, recordId]);
  const apart = rows.apart?.rowId === recordId ? rows.apart : undefined;
  const row = recordId ? (rowsById.get(recordId) ?? apart?.row) : undefined;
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
  // panel says when that read fails, or finds none, and when the row it
  // showed is there no more.
  const lacks = recordId && !row ? (apart?.lacks ?? "reading") : undefined;
  // A field being edited in the panel when its row goes: nothing is
  // written, and the text comes back, as from a cell of the grid.
  const { t } = useLingui();
  const copy = useCopy();
  const fieldDraft = useRef<(() => string) | null>(null);
  const onFieldDraft = useCallback((read: (() => string) | null) => {
    fieldDraft.current = read;
  }, []);
  const giveBack = useEffectEvent(() => {
    const text = fieldDraft.current?.().trim();
    fieldDraft.current = null;
    if (!text) return;
    toast.warning(t`The row you were editing was deleted. Nothing was saved.`, {
      duration: Number.POSITIVE_INFINITY,
      description: t`What you typed: ${text}`,
      action: { label: t`Copy`, onClick: () => copy(text) },
    });
  });
  useEffect(() => {
    if (lacks === "gone") giveBack();
  }, [lacks]);
  return {
    row,
    open,
    close,
    previous: beside(-1),
    next: beside(1),
    commentDraft: comments[recordId ?? ""] ?? NO_COMMENT,
    onCommentDraft: (rowId: string, draft: CommentDraft) =>
      setComments((all) => ({ ...all, [rowId]: draft })),
    onFieldDraft,
    lacks,
    error: apart?.error,
  };
}
