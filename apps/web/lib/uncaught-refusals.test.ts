import { TRPCClientError } from "@trpc/client";
import { describe, expect, it } from "vitest";
import { Unreached } from "./reach";
import { sayUncaughtRefusals } from "./uncaught-refusals";

function rejected(reason: unknown): PromiseRejectionEvent {
  const event = new Event("unhandledrejection", {
    cancelable: true,
  }) as PromiseRejectionEvent;
  Object.defineProperty(event, "reason", { value: reason });
  return event;
}

function listening() {
  const target = new EventTarget();
  const said: unknown[] = [];
  const stop = sayUncaughtRefusals(target, (cause) => said.push(cause));
  return { target, said, stop };
}

describe("sayUncaughtRefusals", () => {
  it("says a call to the server that failed with no code to catch it", () => {
    const { target, said } = listening();
    const refused = TRPCClientError.from({
      error: {
        message: "x",
        code: -32603,
        data: { reason: { code: "access_denied" } },
      },
    });
    const unreached = TRPCClientError.from(new TypeError("Failed to fetch"));
    const fileLost = new Unreached();
    const events = [rejected(refused), rejected(unreached), rejected(fileLost)];
    for (const event of events) target.dispatchEvent(event);
    expect(said).toEqual([refused, unreached, fileLost]);
    // Said, it is handled: the browser no longer reports it as uncaught.
    expect(events.map((event) => event.defaultPrevented)).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("leaves the page's own failures, calls given up, and stops when asked", () => {
    const { target, said, stop } = listening();
    // A fault of the page is told to the instance (`report-failure.ts`).
    const fault = rejected(new TypeError("x is undefined"));
    target.dispatchEvent(fault);
    expect(fault.defaultPrevented).toBe(false);
    target.dispatchEvent(rejected("a thrown string"));
    // A read cancelled because its screen went away did not fail.
    target.dispatchEvent(
      rejected(
        TRPCClientError.from(
          new DOMException("The operation was aborted.", "AbortError"),
        ),
      ),
    );
    expect(said).toEqual([]);
    stop();
    target.dispatchEvent(
      rejected(TRPCClientError.from(new TypeError("Failed to fetch"))),
    );
    expect(said).toEqual([]);
  });
});
