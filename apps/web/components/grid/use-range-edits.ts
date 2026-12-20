import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useRef, type ClipboardEvent } from "react";
import { toast } from "sonner";
import { readingIn, useRefusedText } from "../../lib/cell-reading";
import { copyText } from "../../lib/clipboard";
import type { CatalogColumn, RowItem } from "../../lib/types";
import { isComputedField, isLinkField } from "../fields/field-meta";
import { useTable, type CellValue } from "../table/table-context";
import { copyBuffer } from "./copy-buffer";
import {
  copiedCells,
  isEditableColumn,
  parseClipboard,
  pasteWarnings,
  planPaste,
  type PasteRefusal,
} from "./grid-clipboard";
import {
  clearUpdates,
  fillDownUpdates,
  fillSeriesUpdates,
  MAX_RANGE_ROWS,
  MAX_SERIES_ROWS,
} from "./grid-edits";
import type { GridSelection, Range } from "./selection";

/** How many rows of a long selection are read at once, ten pages. */
const READ_AT_ONCE = 1_000;

/**
 * What a range of the grid does to its cells: clear them, fill them down
 * or with a series, copy them, and take a paste. Each first reads the rows
 * it writes, those the page has not read yet included, and refuses with a
 * toast when they cannot be read.
 */
export function useRangeEdits(input: {
  selection: GridSelection;
  columns: readonly CatalogColumn[];
  /** How many rows the view shows, folded groups aside. */
  rowCount: number;
  /** The row shown at a place, if it is read. */
  rowAt: (position: number) => RowItem | undefined;
  /** Reads the rows shown from one place to another. */
  waitFor: (from: number, to: number) => Promise<boolean>;
  canEdit: boolean;
  /** Whether a paste may add the rows it needs below the last. */
  canInsert: boolean;
  onInsertRows: (rows: Array<Record<string, CellValue>>) => Promise<void>;
}) {
  const { t } = useLingui();
  const table = useTable();
  const refusedText = useRefusedText();
  /** The notice of the values a paste refused, which stays until closed. */
  const refusalShown = useRef<string | number | null>(null);
  const { selection, columns, rowCount, rowAt, waitFor, canEdit } = input;

  function selectedRows(): RowItem[] {
    const range = selection.getRange();
    if (!range) return [];
    const list: RowItem[] = [];
    for (let r = range.r1; r <= range.r2; r += 1) {
      const row = rowAt(r);
      if (row) list.push(row);
    }
    return list;
  }

  /** The fields of a range, first to last. */
  const columnsOf = (range: Range) => columns.slice(range.c1, range.c2 + 1);

  /** The rows shown from one place to another, a hole for one not read. */
  const rowsBetween = (from: number, to: number) =>
    Array.from({ length: Math.max(to - from + 1, 0) }, (_, offset) =>
      rowAt(from + offset),
    );

  /**
   * How many rows the selection covers, read or not: those deleted under it
   * since it was made are no longer of it.
   */
  function selectedCount(): number {
    const range = selection.getRange();
    return range
      ? Math.max(Math.min(range.r2, rowCount - 1) - range.r1 + 1, 0)
      : 0;
  }

  /**
   * Every row of the selection, those not read yet read first: what is done
   * to a selection is done to all of it. Null when it holds more rows than
   * the grid reads at once, or when they cannot be read, which it says.
   */
  async function readSelected(): Promise<RowItem[] | null> {
    const range = selection.getRange();
    if (!range) return [];
    if (selectedCount() > MAX_RANGE_ROWS) {
      toast.error(
        plural(MAX_RANGE_ROWS, {
          one: "Select # row at most. To take more out, export the view.",
          other: "Select # rows at most. To take more out, export the view.",
        }),
      );
      return null;
    }
    for (let from = range.r1; from <= range.r2; from += READ_AT_ONCE) {
      const to = Math.min(from + READ_AT_ONCE - 1, range.r2);
      if (await waitFor(from, to)) continue;
      toast.error(t`Could not load the rows selected`);
      return null;
    }
    return rowsBetween(range.r1, range.r2).filter((row) => row !== undefined);
  }

  async function clearRange() {
    const range = selection.getRange();
    if (!range || !canEdit) return;
    const selected = await readSelected();
    if (!selected) return;
    const updates = clearUpdates(selected, columnsOf(range));
    if (updates.length > 0) await table.updateCells(updates);
  }

  async function fillDown(target: Range) {
    const ready = await waitFor(target.r1, target.r2);
    if (!ready) {
      toast.error(t`Could not load the rows to fill`);
      return;
    }
    const updates = fillDownUpdates(
      rowsBetween(target.r1, target.r2),
      columnsOf(target),
    );
    if (updates.length > 0) await table.updateCells(updates);
  }

  async function applyFill(to: number) {
    const held = selection.getState();
    const range = selection.getRange();
    if (!range) return;
    const count = to - range.r2;
    if (count <= 0) return;
    const ready = await waitFor(range.r1, range.r2 + count);
    if (!ready) {
      toast.error(t`Could not load the rows to fill`);
      return;
    }
    const updates = fillSeriesUpdates(
      selectedRows(),
      rowsBetween(range.r2 + 1, range.r2 + count),
      columnsOf(range),
    );
    if (updates.length > 0) await table.updateCells(updates);
    // The range grows over what it filled.
    selection.updateIfStill(held, {
      anchor: { r: range.r1, c: range.c1 },
      active: { r: range.r2 + count, c: range.c2 },
    });
  }

  /** How many rows under the selection a series can reach. */
  function seriesRoom() {
    const range = selection.getRange();
    if (!range || !columnsOf(range).some(isEditableColumn)) return 0;
    return Math.min(Math.max(rowCount - 1 - range.r2, 0), MAX_SERIES_ROWS);
  }

  /** The text of these rows, their stored cells kept for a paste in this tab. */
  function textOf(rows: RowItem[], range: Range): string {
    const { text, cells } = copiedCells(
      rows,
      columnsOf(range),
      table.locale,
      table.people,
    );
    copyBuffer.keep(text, cells);
    return text;
  }

  function sayCopied(rows: number, range: Range) {
    const cells = rows * (range.c2 - range.c1 + 1);
    toast.success(
      plural(cells, { one: "# cell copied", other: "# cells copied" }),
    );
  }

  /** Copies the selection, once every row of it is read. */
  async function copyRange() {
    const range = selection.getRange();
    if (!range) return;
    const selected = await readSelected();
    if (!selected) return;
    if (await copyText(textOf(selected, range))) {
      sayCopied(selected.length, range);
    } else {
      // Some browsers let a page copy only as the key is pressed.
      toast.warning(t`These rows are ready now: copy them again.`);
    }
  }

  function onCopy(event: ClipboardEvent<HTMLDivElement>) {
    const range = selection.getRange();
    if (selection.getState().editing || !range) return;
    event.preventDefault();
    const read = selectedRows();
    if (read.length < selectedCount()) {
      void copyRange();
      return;
    }
    event.clipboardData.setData("text/plain", textOf(read, range));
    sayCopied(read.length, range);
  }

  /** The rows a paste writes, from its first: none when one cannot be read. */
  async function pasteRows(
    start: number,
    needed: number,
  ): Promise<RowItem[] | null> {
    const end = Math.min(start + needed - 1, Math.max(rowCount - 1, 0));
    if (end >= start && !(await waitFor(start, end))) return null;
    const loaded: RowItem[] = [];
    for (let r = start; r < start + needed; r += 1) {
      const row = rowAt(r);
      if (row) loaded[r - start] = row;
      else if (r < rowCount) return null;
    }
    return loaded;
  }

  /** Why a field did not take a pasted value. */
  function whyRefused({ column, refused }: PasteRefusal): string {
    const field = column.label;
    if (refused) return refusedText(field, refused, column.fieldType);
    if (isComputedField(column.fieldType)) {
      return t`“${field}” is calculated and takes no value`;
    }
    return isLinkField(column.fieldType)
      ? t`“${field}” is a link: choose its rows in the cell`
      : t`“${field}” can only be read`;
  }

  async function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    const held = selection.getState();
    const { active, editing } = held;
    const range = selection.getRange();
    if (editing || !active || !canEdit) return;
    event.preventDefault();
    const pasted = event.clipboardData.getData("text/plain");
    const matrix = parseClipboard(pasted);
    const exact = copyBuffer.recall(pasted);
    const start = range ? { r: range.r1, c: range.c1 } : active;
    const needed = Math.max(matrix.length, range ? range.r2 - range.r1 + 1 : 1);
    const loadedRows = await pasteRows(start.r, needed);
    if (!loadedRows) {
      toast.error(t`Could not load the rows to paste into`);
      return;
    }
    const people = [...table.people.values()];
    const plan = planPaste({
      matrix,
      exact,
      reading: readingIn(table.locale),
      canInsert: input.canInsert,
      rows: loadedRows,
      columns,
      startRow: 0,
      startColumn: start.c,
      range: range
        ? { rows: range.r2 - range.r1 + 1, columns: range.c2 - range.c1 + 1 }
        : undefined,
      resolveUser: (text) =>
        people.find(
          (person) => person.displayName.toLowerCase() === text.toLowerCase(),
        )?.id,
    });
    // One step, however many rows: undone at once, and asked for one
    // reason. Refused, or its reason not given, it adds no row below.
    const saved =
      plan.updates.length === 0 || (await table.updateCells(plan.updates));
    if (!saved) return;
    if (plan.inserts.length > 0) {
      await input.onInsertRows(plan.inserts);
    }
    // What the paste before could not do gives way to this one's.
    if (refusalShown.current !== null) toast.dismiss(refusalShown.current);
    refusalShown.current = null;
    for (const notice of pasteWarnings(plan, start.r + 1, whyRefused)) {
      const shown = toast.warning(notice.said, {
        ...(notice.reasons.length > 0
          ? { description: notice.reasons.join("\n") }
          : {}),
        ...(notice.stays ? { duration: Infinity } : {}),
      });
      if (notice.stays) refusalShown.current = shown;
    }
    // What was pasted becomes the selection.
    selection.updateIfStill(held, {
      anchor: start,
      active: {
        r: start.r + Math.max(matrix.length, 1) - 1,
        c: Math.min(columns.length - 1, start.c + (matrix[0]?.length ?? 1) - 1),
      },
    });
  }

  return {
    selectedRows,
    selectedCount,
    readSelected,
    clearRange,
    fillDown,
    applyFill,
    seriesRoom,
    copyRange,
    onCopy,
    onPaste,
  };
}
