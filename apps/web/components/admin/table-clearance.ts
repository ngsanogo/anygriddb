/** A box on screen, as `getBoundingClientRect` gives it. */
export type Box = { top: number; bottom: number; left: number; right: number };

/**
 * How far a table scrolls so that what took the keyboard is clear of what
 * stays while it scrolls: down past the header row (`up`, taken off its
 * scroll from the top), and left of a column kept at the end (`right`,
 * added to its scroll from the left), never so far that the target's own
 * start leaves the table. What lies in the header is left to the browser
 * up and down: the header is always in view.
 */
export function clearance(
  target: Box,
  staying: { head?: Box | undefined; end?: Box | undefined },
  table: Box,
  inHead: boolean,
): { up: number; right: number } {
  const { head, end } = staying;
  const up =
    head && !inHead && target.top < head.bottom ? head.bottom - target.top : 0;
  const right =
    end && target.right > end.left
      ? Math.min(target.right - end.left, Math.max(0, target.left - table.left))
      : 0;
  return { up, right };
}
