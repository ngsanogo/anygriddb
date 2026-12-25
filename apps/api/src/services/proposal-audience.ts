/**
 * Who is told that a change waits on a row (ADR 0237): those who may write
 * the table's rows. Where they are more than a notice goes to, the base's
 * managers instead, the same ones each time.
 */
export async function proposalAudience(
  writers: readonly string[],
  managers: () => Promise<readonly string[]>,
  most: number,
): Promise<string[]> {
  if (writers.length <= most) return [...writers];
  return [...(await managers())]
    .sort((one, other) => one.localeCompare(other))
    .slice(0, most);
}
