/** A wait, in the largest unit that writes it whole. */
export type Wait = { days: number } | { hours: number } | { minutes: number };

/**
 * The longest wait an automation's runs were allowed, as its notice keeps
 * it, in minutes (an hour to a week, as Administration sets it). Nothing
 * for a notice made before it kept one.
 */
export function longestWait(minutes: string | undefined): Wait | null {
  const count = Number(minutes);
  if (!Number.isInteger(count) || count <= 0) return null;
  if (count % 1_440 === 0) return { days: count / 1_440 };
  if (count % 60 === 0) return { hours: count / 60 };
  return { minutes: count };
}
