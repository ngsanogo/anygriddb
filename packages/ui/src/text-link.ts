import type { ClassValue } from "clsx";
import { cn } from "./cn";

/**
 * What reads as a link, a button that acts as one included: the link's
 * colour and its underline, at rest too, thicker under the pointer, so it
 * is told from the text around it by more than its colour. The element is
 * the caller's; what its place needs (a smaller text, its room) is passed
 * after.
 */
export function textLink(...more: ClassValue[]): string {
  return cn(
    "text-primary underline underline-offset-2 hover:decoration-2",
    ...more,
  );
}
