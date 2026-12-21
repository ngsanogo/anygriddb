import {
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { cn } from "./cn";

/** The sides of a box that scrolls sideways where it hides some content. */
export function hiddenSides(box: {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}): { left: boolean; right: boolean } {
  const hidden = box.scrollWidth - box.clientWidth;
  // A pixel of rounding is not a column out of sight.
  if (hidden <= 1) return { left: false, right: false };
  const travelled = Math.abs(box.scrollLeft);
  return { left: travelled > 1, right: travelled < hidden - 1 };
}

/**
 * A table that may be wider than its place: it scrolls here, by pointer
 * and by keyboard, and the page does not. The region is named, and takes
 * Tab so the arrows can read it to its end. A side that hides columns is
 * shaded, so that a table cut at the edge says it goes on; a system's
 * contrast theme draws no gradient, and gets a dashed edge there instead.
 */
export function TableScroll({
  label,
  className,
  children,
  both,
  ref,
  ...props
}: {
  label: string;
  className?: string;
  children: ReactNode;
  /** Scroll in both directions, for a table taller than its place. */
  both?: boolean;
  /** The region that scrolls. */
  ref?: Ref<HTMLDivElement>;
} & HTMLAttributes<HTMLDivElement>) {
  const box = useRef<HTMLDivElement | null>(null);
  const [sides, setSides] = useState({ left: false, right: false, end: 0 });
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const read = () => {
      // A column kept at the end (`data-stays`) hides nothing: the shade
      // goes where the columns pass under it.
      const stays = element.querySelector("[data-stays]");
      const end = Math.round(stays?.getBoundingClientRect().width ?? 0);
      const next = { ...hiddenSides(element), end };
      setSides((now) =>
        now.left === next.left && now.right === next.right && now.end === end
          ? now
          : next,
      );
    };
    const sizes = new ResizeObserver(read);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(element);
      for (const child of element.children) sizes.observe(child);
      read();
    };
    // A table drawn after its wait is a new child: it is watched in turn.
    const content = new MutationObserver(watch);
    content.observe(element, { childList: true });
    element.addEventListener("scroll", read, { passive: true });
    watch();
    return () => {
      element.removeEventListener("scroll", read);
      content.disconnect();
      sizes.disconnect();
    };
  }, []);
  return (
    <div className={cn("relative flex min-w-0 flex-col", className)}>
      <div
        {...props}
        ref={(element) => {
          box.current = element;
          if (typeof ref === "function") return ref(element);
          if (ref) ref.current = element;
        }}
        role="region"
        aria-label={label}
        tabIndex={0} // NOSONAR: a table wider than the frame scrolls by keyboard
        className={cn(
          "min-h-0 min-w-0 flex-1",
          both ? "overflow-auto" : "overflow-x-auto",
          "focus-visible:outline-2 focus-visible:outline-ring",
        )}
      >
        {children}
      </div>
      {sides.left ? (
        <span
          aria-hidden
          data-hidden-side="left"
          className="pointer-events-none absolute inset-y-0 left-0 z-mark w-4 bg-linear-to-r from-foreground/15 to-transparent forced-colors:border-l-2 forced-colors:border-dashed"
        />
      ) : null}
      {sides.right ? (
        <span
          aria-hidden
          data-hidden-side="right"
          className="pointer-events-none absolute inset-y-0 z-mark w-4 bg-linear-to-l from-foreground/15 to-transparent forced-colors:border-r-2 forced-colors:border-dashed"
          style={{ right: sides.end }}
        />
      ) : null}
    </div>
  );
}
