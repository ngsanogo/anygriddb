import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

/**
 * A table that may be wider than its place: it scrolls here, by pointer
 * and by keyboard, and the page does not. The region is named, and takes
 * Tab so the arrows can read it to its end.
 */
export function TableScroll({
  label,
  className,
  children,
  both,
  ...props
}: {
  label: string;
  className?: string;
  children: ReactNode;
  /** Scroll in both directions, for a table taller than its place. */
  both?: boolean;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      role="region"
      aria-label={label}
      tabIndex={0} // NOSONAR: a table wider than the frame scrolls by keyboard
      className={cn(
        "min-w-0",
        both ? "overflow-auto" : "overflow-x-auto",
        "focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
    >
      {children}
    </div>
  );
}
