import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { usePartsRead } from "./drawn-together";

/**
 * A part of a page that a link elsewhere leads to, by its id (`hash`). The
 * page goes to it once what stands above it came, which would push it out of
 * view, and the keyboard goes on from there.
 */
export function Arrival({ id, children }: { id: string; children: ReactNode }) {
  const named = useLocation({ select: (location) => location.hash === id });
  const read = usePartsRead();
  const part = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!named || !read) return;
    // Drawn first: a page held back until now takes no focus.
    const frame = window.requestAnimationFrame(() => {
      part.current?.scrollIntoView({ block: "start" });
      part.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [named, read]);
  return (
    <div ref={part} id={id} tabIndex={-1} className="scroll-mt-4 outline-none">
      {children}
    </div>
  );
}
