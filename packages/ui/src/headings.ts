import type { ClassValue } from "clsx";
import { cn } from "./cn";

/*
 * A heading is drawn by what it heads, not by its place in the page's
 * outline: the element (h2, h3) is the caller's, the size is the role's
 * (docs/brand.md, "Scales"). What a place needs besides (its room, a rule)
 * is passed after and wins.
 */

/** A section of a page, as a ruled section's or a dialog's title: `base`. */
export function sectionHeading(...more: ClassValue[]): string {
  return cn("text-base font-semibold", ...more);
}

/** A part of a section, or of an entity's page: its members, its tables. */
export function partHeading(...more: ClassValue[]): string {
  return cn("text-sm font-semibold", ...more);
}

/**
 * An entity's name over what is said of it: a record, an account, a group,
 * a form. A name someone typed may be one long word: it breaks, never cut.
 */
export function entityHeading(...more: ClassValue[]): string {
  return cn("text-title font-semibold break-words", ...more);
}

/** The label over one of the index's lists (the home's, a base's), ruled. */
export function listHeading(...more: ClassValue[]): string {
  return cn(
    "border-b border-strong-border pb-2 text-xs font-medium text-muted-foreground",
    ...more,
  );
}
