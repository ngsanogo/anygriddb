import type { ClassValue } from "clsx";
import { cn } from "./cn";

/**
 * What a page warns of, drawn alike wherever it is: the warning's surface
 * and its border, so that it is told by more than the colour of its text.
 * The element is the caller's (a paragraph, a list's entry, a link); what
 * its place needs (a smaller text under a form, room for a title) is passed
 * after and wins.
 */
export function notice(...more: ClassValue[]): string {
  return cn(
    "rounded-sm border border-warning/40 bg-warning-surface px-3 py-2 text-sm",
    ...more,
  );
}
