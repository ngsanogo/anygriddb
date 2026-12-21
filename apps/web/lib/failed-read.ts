/**
 * The first of a page's reads that failed, and whether every read still
 * holds what it gave before: a read again on a timer that fails once keeps
 * its data, and the page keeps what it shows, an editor's changes with it.
 */
export function failedRead(
  reads: ReadonlyArray<{ error: unknown; data: unknown }>,
): { error: unknown; kept: boolean } | null {
  const failed = reads.find((read) => read.error);
  if (!failed) return null;
  return {
    error: failed.error,
    kept: reads.every((read) => read.data !== undefined),
  };
}
