/**
 * What a row's history keeps of a change to its list of links (ADR 0231):
 * the whole list while it is short; else how many rows it held, and which
 * left it or joined it. Kept whole whatever its length, a list of twenty
 * thousand rows was written twice for each row added to it.
 */
import { z } from "zod";
import { ceilingOf } from "./limits";

const LISTED_WHOLE = ceilingOf("trail.links_listed");

/** A side of a long list's change, before (`removed`) or after (`added`). */
const longListSchema = z.object({
  count: z.int().min(0),
  removed: z.array(z.string()).default([]),
  added: z.array(z.string()).default([]),
});

type LongList = z.infer<typeof longListSchema>;
type Side = string[] | z.input<typeof longListSchema>;

/** Both sides of a change of a list of links, as the history keeps them. */
export function linkChange(
  before: readonly string[],
  after: readonly string[],
): { before: Side; after: Side } {
  if (Math.max(before.length, after.length) <= LISTED_WHOLE) {
    return { before: [...before], after: [...after] };
  }
  const held = new Set(before);
  const holds = new Set(after);
  return {
    before: {
      count: before.length,
      removed: before.filter((id) => !holds.has(id)),
    },
    after: { count: after.length, added: after.filter((id) => !held.has(id)) },
  };
}

/** A long list's side as the history holds it, or undefined for another. */
export function readLongList(value: unknown): LongList | undefined {
  return longListSchema.safeParse(value).data;
}
