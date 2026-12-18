/** A box on screen, as `getBoundingClientRect` gives it. */
type Box = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type Placement = {
  /** `start`: the panel's left edge on the cell's; `end`: right on right. */
  x: "start" | "end";
  /** `below`: the panel's top on the cell's; `above`: bottom on bottom. */
  y: "below" | "above";
};

/**
 * Where a cell's panel opens so that it stays on screen: from the cell's
 * top left corner, as it always did, unless it would leave what can be seen
 * on that side and fits on the other.
 */
export function panelPlacement(
  cell: Box,
  size: { width: number; height: number },
  visible: Box,
): Placement {
  const overflowsRight = cell.left + size.width > visible.right;
  const fitsLeft = cell.right - size.width >= visible.left;
  const overflowsBottom = cell.top + size.height > visible.bottom;
  const fitsAbove = cell.bottom - size.height >= visible.top;
  return {
    x: overflowsRight && fitsLeft ? "end" : "start",
    y: overflowsBottom && fitsAbove ? "above" : "below",
  };
}

/** How far a note keeps from what it speaks of, in pixels. */
export const NOTE_GAP = 4;

/**
 * Where a note about a field goes so that it stays on screen: under the
 * field, as it always does, unless it would leave what can be seen there
 * and fits over it; from the field's left edge, or its right one at the
 * right of what can be seen.
 */
export function notePlacement(
  field: Box,
  size: { width: number; height: number },
  visible: Box,
): Placement {
  // The note starts past the field's edge on either side: what it needs is
  // the room between that edge and what can be seen.
  return panelPlacement(
    {
      top: field.bottom + NOTE_GAP,
      bottom: field.top - NOTE_GAP,
      left: field.left,
      right: field.right,
    },
    size,
    visible,
  );
}

/** The window's box in a page's coordinates, with its scroll bars. */
type Viewport = {
  innerWidth: number;
  innerHeight: number;
  visualViewport?: Pick<
    VisualViewport,
    "offsetTop" | "offsetLeft" | "width" | "height"
  > | null;
};

/**
 * What of the page can be seen. A phone's keyboard, or a page zoomed in,
 * leaves less than the window: the visual viewport says what is left,
 * where it says anything.
 */
export function viewportBox(view: Viewport): Box {
  const seen = view.visualViewport;
  if (!seen) {
    return {
      top: 0,
      left: 0,
      right: view.innerWidth,
      bottom: view.innerHeight,
    };
  }
  return {
    top: seen.offsetTop,
    left: seen.offsetLeft,
    right: seen.offsetLeft + seen.width,
    bottom: seen.offsetTop + seen.height,
  };
}

/** What of an element can be seen: the window, cut by every scrolling box. */
export function visibleBox(element: Element): Box {
  const box = viewportBox(window);
  for (
    let parent = element.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    const style = getComputedStyle(parent);
    if (style.overflowX === "visible" && style.overflowY === "visible") {
      continue;
    }
    const clip = parent.getBoundingClientRect();
    box.top = Math.max(box.top, clip.top);
    box.left = Math.max(box.left, clip.left);
    box.right = Math.min(box.right, clip.right);
    box.bottom = Math.min(box.bottom, clip.bottom);
  }
  return box;
}
