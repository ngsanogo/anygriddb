import { TRPCClientError } from "@trpc/client";
import { Unreached } from "./reach";

/**
 * A call to the server whose failure no code caught: a change sent from a
 * button that has no place of its own to say a refusal. The window's
 * `unhandledrejection` saw it, the instance was not told (a refusal is
 * the server's own answer, `report-failure.ts`), and the person saw
 * nothing happen. Each is handed to `say`, and is then handled: the
 * browser no longer reports it as the page's own failure. A call given up
 * on purpose (a read cancelled) did not fail.
 */
export function sayUncaughtRefusals(
  target: Pick<Window, "addEventListener" | "removeEventListener">,
  say: (cause: Error) => void,
): () => void {
  const listener = (event: PromiseRejectionEvent) => {
    const cause: unknown = event.reason;
    if (!refused(cause)) return;
    say(cause);
    event.preventDefault();
  };
  target.addEventListener("unhandledrejection", listener);
  return () => target.removeEventListener("unhandledrejection", listener);
}

/** A call the server refused, or one that got no answer. */
function refused(cause: unknown): cause is Error {
  if (cause instanceof Unreached) return true;
  return cause instanceof TRPCClientError && !givenUp(cause);
}

function givenUp(cause: Error): boolean {
  const first: unknown = cause.cause;
  return (
    typeof first === "object" &&
    first !== null &&
    "name" in first &&
    first.name === "AbortError"
  );
}
