import { z } from "zod";

/**
 * What a header may hold on the way out: a tab and the printable
 * characters of Latin-1. Anything else (a line end, a space of no width
 * pasted with a key) is refused when it is saved, since no call could
 * carry it.
 */
export function headerValueSchema(maxLength: number) {
  return z
    .string()
    .max(maxLength)
    .regex(/^[\t\x20-\x7e\x80-\xff]*$/);
}
