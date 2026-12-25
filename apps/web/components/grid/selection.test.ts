import { describe, expect, it, vi } from "vitest";
import {
  ACTIVE,
  CORNER,
  EDITING,
  FILLING,
  GridSelection,
  SELECTED,
  cellId,
  holdsCell,
} from "./selection";

describe("grid selection", () => {
  it("flags the range, the active cell, and the fill handle's corner", () => {
    const selection = new GridSelection();
    selection.update({ anchor: { r: 1, c: 1 }, active: { r: 3, c: 2 } });
    expect(selection.getRange()).toEqual({ r1: 1, c1: 1, r2: 3, c2: 2 });
    expect(selection.flags(0, 0)).toBe(0);
    expect(selection.flags(2, 1)).toBe(SELECTED);
    expect(selection.flags(3, 2)).toBe(SELECTED | ACTIVE | CORNER);
    selection.update({ fillTo: 5 });
    expect(selection.flags(4, 1)).toBe(FILLING);
    expect(selection.flags(4, 3)).toBe(0);
    selection.update({
      editing: { rowId: "r3", column: "b", cell: { r: 3, c: 2 } },
    });
    expect(selection.flags(3, 2, "r3", "b") & EDITING).toBe(EDITING);
    expect(selection.isEditingRow("r3")).toBe(true);
    expect(selection.isEditingRow("r2")).toBe(false);
  });

  it("says which cells a range holds, by its lines and its columns", () => {
    const range = { r1: 1, c1: 1, r2: 3, c2: 2 };
    expect(holdsCell(range, { r: 1, c: 1 })).toBe(true);
    expect(holdsCell(range, { r: 3, c: 2 })).toBe(true);
    expect(holdsCell(range, { r: 2, c: 0 })).toBe(false);
    expect(holdsCell(range, { r: 2, c: 3 })).toBe(false);
    expect(holdsCell(range, { r: 0, c: 1 })).toBe(false);
    expect(holdsCell(range, { r: 4, c: 1 })).toBe(false);
    expect(holdsCell(null, { r: 0, c: 0 })).toBe(false);
  });

  it("gives another range once it moves, for whoever draws it", () => {
    const selection = new GridSelection();
    selection.update({ anchor: { r: 1, c: 1 }, active: { r: 3, c: 1 } });
    const { getRange } = selection;
    const before = getRange();
    expect(getRange()).toBe(before);
    // Escape: the active cell alone, the state's cells being the same.
    selection.update({ anchor: null });
    expect(getRange()).toEqual({ r1: 3, c1: 1, r2: 3, c2: 1 });
  });

  it("keeps the edit on its row when the rows shift under it", () => {
    const selection = new GridSelection();
    const cell = { r: 3, c: 2 };
    selection.update({
      active: cell,
      editing: { rowId: "r3", column: "b", cell },
    });
    // Another row came to that place: it is not the one edited.
    expect(selection.flags(3, 2, "r9", "b") & EDITING).toBe(0);
    // The edited row, wherever it now stands, still is.
    expect(selection.flags(2, 2, "r3", "b") & EDITING).toBe(EDITING);
    selection.followEdit({ r: 2, c: 2 });
    expect(selection.getState().active).toEqual({ r: 2, c: 2 });
    expect(selection.getState().editing?.cell).toEqual({ r: 2, c: 2 });
    expect(selection.getState().editing?.rowId).toBe("r3");
  });

  it("does not move anything when no edit is open, or it has not moved", () => {
    const selection = new GridSelection();
    selection.update({ active: { r: 1, c: 1 } });
    selection.followEdit({ r: 5, c: 5 });
    expect(selection.getState().active).toEqual({ r: 1, c: 1 });
    const cell = { r: 2, c: 0 };
    selection.update({
      active: cell,
      editing: { rowId: "r2", column: "a", cell },
    });
    const listener = vi.fn();
    selection.subscribe(listener);
    selection.followEdit({ r: 2, c: 0 });
    expect(listener).not.toHaveBeenCalled();
  });

  it("gives back what an editor held, once, even after it is gone", () => {
    const selection = new GridSelection();
    expect(selection.takeDraft()).toBe("");
    selection.holdDraft(() => "typed");
    expect(selection.takeDraft()).toBe("typed");
    expect(selection.takeDraft()).toBe("");
  });

  it("does not hand one editor's text to the next", () => {
    const selection = new GridSelection();
    const cell = { r: 0, c: 0 };
    selection.update({ editing: { rowId: "r1", column: "a", cell } });
    selection.holdDraft(() => "for r1");
    // Moved with its row, it is the same edit.
    selection.followEdit({ r: 1, c: 0 });
    selection.update({ editing: { rowId: "r2", column: "a", cell } });
    expect(selection.takeDraft()).toBe("");
  });

  it("carries an edit over to the next editor, with what was typed", () => {
    const selection = new GridSelection();
    selection.carryEdit("no edit to carry");
    expect(selection.getState().editing).toBeNull();
    const cell = { r: 0, c: 0 };
    selection.update({ editing: { rowId: "r1", column: "a", cell } });
    selection.holdDraft(() => "half");
    selection.carryEdit(selection.takeDraft());
    expect(selection.getState().editing?.text).toBe("half");
    // Until that editor opens, the text is not lost with the grid.
    expect(selection.takeDraft()).toBe("half");
    selection.holdDraft(() => "half a word");
    expect(selection.takeDraft()).toBe("half a word");
  });

  it("tells subscribers only about real changes", () => {
    const selection = new GridSelection();
    const listener = vi.fn();
    selection.subscribe(listener);
    const cell = { r: 0, c: 0 };
    selection.update({ active: cell });
    selection.update({ active: cell });
    expect(listener).toHaveBeenCalledOnce();
    // The range runs from the active cell alone without an anchor.
    expect(selection.getRange()).toEqual({ r1: 0, c1: 0, r2: 0, c2: 0 });
  });

  it("leaves alone what was chosen while a save lasted", () => {
    const selection = new GridSelection();
    selection.update({ active: { r: 0, c: 0 } });
    // Nothing moved since the save began: what it selects is taken.
    const untouched = selection.getState();
    selection.updateIfStill(untouched, {
      anchor: { r: 0, c: 0 },
      active: { r: 2, c: 0 },
    });
    expect(selection.getRange()).toEqual({ r1: 0, c1: 0, r2: 2, c2: 0 });
    // Another cell was chosen meanwhile: it stays.
    const before = selection.getState();
    selection.update({ anchor: null, active: { r: 5, c: 1 } });
    selection.updateIfStill(before, { active: { r: 9, c: 9 } });
    expect(selection.getState().active).toEqual({ r: 5, c: 1 });
  });
  it("flags each edge of a range and nothing one cell past it", () => {
    const selection = new GridSelection();
    selection.update({ anchor: { r: 1, c: 1 }, active: { r: 3, c: 2 } });
    // Its first row and column are in it, those before and after are not.
    expect(selection.flags(1, 1)).toBe(SELECTED);
    expect(selection.flags(0, 1)).toBe(0);
    expect(selection.flags(4, 1)).toBe(0);
    expect(selection.flags(2, 0)).toBe(0);
    expect(selection.flags(2, 3)).toBe(0);
    // The active cell's row and column alone make neither active nor corner.
    expect(selection.flags(3, 1)).toBe(SELECTED);
    expect(selection.flags(1, 2)).toBe(SELECTED);
  });

  it("flags as filled the rows after the range down to the fill's last, in its columns", () => {
    const selection = new GridSelection();
    selection.update({
      anchor: { r: 1, c: 1 },
      active: { r: 3, c: 2 },
      fillTo: 5,
    });
    expect(selection.flags(3, 1)).toBe(SELECTED);
    expect(selection.flags(4, 2)).toBe(FILLING);
    expect(selection.flags(5, 1)).toBe(FILLING);
    expect(selection.flags(6, 1)).toBe(0);
    expect(selection.flags(5, 0)).toBe(0);
  });

  it("flags only the field of the row edited, and nothing where nothing is chosen", () => {
    const selection = new GridSelection();
    expect(selection.flags(0, 0)).toBe(0);
    expect(selection.isEditingRow(undefined)).toBe(false);
    expect(selection.isEditingRow("r3")).toBe(false);
    // An edit open with no cell active: the edited cell alone is flagged.
    selection.update({
      editing: { rowId: "r3", column: "b", cell: { r: 3, c: 2 } },
    });
    expect(selection.flags(3, 2, "r3", "b")).toBe(EDITING);
    expect(selection.flags(3, 1, "r3", "a")).toBe(0);
    expect(selection.flags(3, 2, "r4", "b")).toBe(0);
    expect(selection.isEditingRow(undefined)).toBe(false);
  });

  it("tells of an anchor moved alone, and no more once unsubscribed", () => {
    const selection = new GridSelection();
    selection.update({ active: { r: 2, c: 2 } });
    const listener = vi.fn();
    const stop = selection.subscribe(listener);
    selection.update({ anchor: { r: 0, c: 0 } });
    expect(listener).toHaveBeenCalledOnce();
    expect(selection.getRange()).toEqual({ r1: 0, c1: 0, r2: 2, c2: 2 });
    stop();
    selection.update({ anchor: null });
    expect(listener).toHaveBeenCalledOnce();
    expect(selection.getRange()).toEqual({ r1: 2, c1: 2, r2: 2, c2: 2 });
  });

  it("keeps an editor's text while its cell stays edited, and drops it for another field", () => {
    const selection = new GridSelection();
    const cell = { r: 0, c: 0 };
    selection.update({ editing: { rowId: "r1", column: "a", cell } });
    selection.holdDraft(() => "typed");
    // The selection moves, the edit does not.
    selection.update({ active: { r: 4, c: 4 } });
    expect(selection.takeDraft()).toBe("typed");
    selection.holdDraft(() => "typed");
    selection.update({ editing: { rowId: "r1", column: "b", cell } });
    expect(selection.takeDraft()).toBe("");
  });

  it("follows an edit moved to another column of the same row", () => {
    const selection = new GridSelection();
    const cell = { r: 2, c: 0 };
    selection.update({
      active: cell,
      editing: { rowId: "r2", column: "a", cell },
    });
    selection.followEdit({ r: 2, c: 3 });
    expect(selection.getState().active).toEqual({ r: 2, c: 3 });
  });

  it("names a cell's element by its grid, row and column", () => {
    expect(cellId("grid-1", 2, 13)).toBe("grid-1-r2-c13");
  });
});
