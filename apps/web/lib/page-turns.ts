/**
 * Where a list read a page at a time, from a cursor, may go: back to the
 * page before it, or on to the next one. Nowhere while a page is being
 * turned: the page shown is still the one before, and a second click
 * would turn from it again, showing the same page twice or going back two.
 */
export function pageTurns(
  cursors: readonly string[],
  page: { next: string | null } | undefined,
  turning: boolean,
): { back: boolean; on: string | null } {
  if (turning) return { back: false, on: null };
  return { back: cursors.length > 0, on: page?.next ?? null };
}
