import { useEffect, useState } from "react";

/** How long a page holds its parts back for its slowest first read, in ms. */
export const DRAWN_TOGETHER_MS = 1000;

/**
 * Whether a page draws its parts now: once none of its first reads is still
 * on its way, or once it waited for them long enough, and from then on.
 */
export function mayDraw(state: {
  loading: boolean;
  late: boolean;
  drawnBefore: boolean;
}): boolean {
  return state.drawnBefore || state.late || !state.loading;
}

/**
 * Draws a page's parts together: a part that came after the others pushed
 * every part under it down as the page was read. `loading` says whether
 * one of the reads the page's parts make is on its way for the first time
 * (a query's `isLoading`, which a read not asked for leaves false). One
 * read that hangs does not keep the page blank: past `DRAWN_TOGETHER_MS`,
 * the parts that came are drawn. Once drawn, the page stays drawn.
 */
export function useDrawnTogether(loading: boolean): boolean {
  const [late, setLate] = useState(false);
  const [drawnBefore, setDrawnBefore] = useState(false);
  const draw = mayDraw({ loading, late, drawnBefore });
  if (draw && !drawnBefore) setDrawnBefore(true);
  useEffect(() => {
    if (drawnBefore) return;
    const timer = window.setTimeout(() => setLate(true), DRAWN_TOGETHER_MS);
    return () => window.clearTimeout(timer);
  }, [drawnBefore]);
  return draw;
}
