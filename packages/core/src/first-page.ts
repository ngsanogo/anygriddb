import { z } from "zod";

/**
 * What a first page says of its address when it asks who is there: the
 * table it opens, when it names one.
 */
export const firstPageInputSchema = z
  .object({ tableId: z.uuid().optional() })
  .strict();

/**
 * Whether the server answers this session's reads yet. Where the policy
 * asks an account for a second factor (ADR 0043), everything but the
 * account's own setup is refused until it has one: the lists every page
 * shares (the bases, the pins, the notifications, the jobs) wait for it
 * rather than be refused, one after the other, on a new account's first
 * page.
 */
export function mayRead(
  user: { mfaRequired: boolean; mfaEnrolled: boolean } | null | undefined,
): boolean {
  return Boolean(user) && !(user?.mfaRequired && !user.mfaEnrolled);
}
