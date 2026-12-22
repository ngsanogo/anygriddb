import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import { sessionRead } from "./session";
import { useTRPC } from "./trpc";

/**
 * How often, at most, the server hears that someone is at work: well under
 * half of the shortest idle window an instance may set (five minutes),
 * past which the server renews a session that asks.
 */
const TOLD_EVERY = 60_000;

/** What says that someone is at the page, whichever way they write. */
const SIGNS = ["keydown", "input", "pointerdown", "wheel"] as const;

/**
 * Tells of an activity at once, then at most once in `every` milliseconds
 * while it lasts. What came in between is told at the end of that time: the
 * last sign of someone is never the one left out.
 */
export function toldOf(
  tell: () => void,
  every: number,
): { seen: () => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let since = false;
  const now = () => {
    since = false;
    timer = setTimeout(() => {
      timer = undefined;
      if (since) now();
    }, every);
    tell();
  };
  return {
    seen() {
      if (timer === undefined) now();
      else since = true;
    },
    stop() {
      clearTimeout(timer);
      timer = undefined;
      since = false;
    },
  };
}

/**
 * Keeps the session of someone at work. The server ends a session it has
 * not heard from for a while, and a page asks nothing while a long comment
 * is typed or a long text read: it went to the sign-in page under the hand
 * that wrote. The session is read again as long as someone is there, which
 * renews it as any call does, up to its longest life.
 */
export function useSessionKept(signedIn: boolean): void {
  const queryClient = useQueryClient();
  const api = useTRPC();
  const tell = useEffectEvent(() => {
    // Not answered, it is asked again at the next sign: the page says by
    // itself when the server is out of reach.
    queryClient
      .query({ ...sessionRead(api), staleTime: 0 })
      .catch(() => undefined);
  });
  useEffect(() => {
    if (!signedIn) return;
    const told = toldOf(() => tell(), TOLD_EVERY);
    const options = { capture: true, passive: true };
    for (const sign of SIGNS) window.addEventListener(sign, told.seen, options);
    return () => {
      for (const sign of SIGNS)
        window.removeEventListener(sign, told.seen, options);
      told.stop();
    };
  }, [signedIn]);
}
