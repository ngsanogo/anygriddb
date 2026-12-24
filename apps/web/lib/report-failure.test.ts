import { TRPCClientError } from "@trpc/client";
import { afterEach, describe, expect, it } from "vitest";
import {
  KEEPALIVE_BUDGET_BYTES,
  releaseKeepalive,
  reserveKeepalive,
} from "./keepalive-budget";
import { Refused } from "../components/shell/dialogs";
import { RefusedBeforeCall, Unreached } from "./reach";
import {
  failureReporter,
  isOwnFault,
  postFailure,
  reportUncaught,
  type FailureReport,
} from "./report-failure";
import { FileRefused } from "./send-file";
import { StepGivenUp } from "./undo-stack";

afterEach(() => {
  releaseKeepalive(KEEPALIVE_BUDGET_BYTES);
});

function reporter() {
  const sent: FailureReport[] = [];
  const report = failureReporter(
    (item) => sent.push(item),
    () => "/b/1/t/2",
  );
  return { sent, report };
}

describe("failures a page reports", () => {
  it("says what failed and where, once per failure", () => {
    const { sent, report } = reporter();
    const failure = new TypeError("Cannot read properties of undefined");
    report("render", failure);
    // The window sees the same failure after the page caught it.
    report("error", failure);
    report("error", "a thrown string");
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({
      kind: "render",
      message: "Cannot read properties of undefined",
      path: "/b/1/t/2",
    });
    expect(sent[0]?.stack).toContain("TypeError");
    expect(sent[1]).toEqual({
      kind: "error",
      message: "a thrown string",
      path: "/b/1/t/2",
    });
  });

  it("stops after a few, bounds its words, and leaves refused calls out", () => {
    const { sent, report } = reporter();
    report("rejection", new TRPCClientError("Request rejected"));
    // A request with no answer is the network's, not the page's.
    report("error", new Unreached({ cause: new TypeError("Failed to fetch") }));
    expect(sent).toEqual([]);
    report("error", new Error("x".repeat(2_000)));
    expect(sent[0]?.message).toHaveLength(500);
    for (let index = 0; index < 20; index += 1) {
      report("error", new Error(`failure ${String(index)}`));
    }
    expect(sent).toHaveLength(5);
  });

  it("leaves out what the server refused, by whichever door it said so", () => {
    const { sent, report } = reporter();
    // A procedure's refusal, with its reason.
    report(
      "error",
      Object.assign(new TRPCClientError("Request rejected"), {
        data: { reason: { code: "no_row" } },
      }),
    );
    // One refused before any procedure ran: the rate limit.
    report("error", new RefusedBeforeCall("rate_limited"));
    // An HTTP route's body, and a job that ended on a refusal.
    report("error", { error: "Not found", code: "no_row" });
    report("error", { status: "failed", reason: { code: "no_row" } });
    expect(sent).toEqual([]);
    expect(isOwnFault(new RefusedBeforeCall("rate_limited"))).toBe(false);
  });

  it("leaves out what stopped an action with nothing having failed", () => {
    const { sent, report } = reporter();
    report("error", new FileRefused("too_large"));
    report("error", new StepGivenUp());
    report("error", new Refused("Type the base's name to delete it"));
    expect(sent).toEqual([]);
    // The page's own fault, met by the same action, is told.
    const fault = new TypeError("step is not a function");
    expect(isOwnFault(fault)).toBe(true);
    report("error", fault);
    expect(sent).toHaveLength(1);
  });

  it("tells what no code caught, but not a size observer's notice", () => {
    const { sent, report } = reporter();
    const listeners = new Map<string, (event: unknown) => void>();
    const target = {
      addEventListener: (type: string, listener: (event: unknown) => void) => {
        listeners.set(type, listener);
      },
    } as unknown as Pick<Window, "addEventListener">;
    reportUncaught(target, report);
    const error = listeners.get("error");
    const rejection = listeners.get("unhandledrejection");
    // The browser's notice comes with no error: nothing was thrown.
    error?.({
      error: null,
      message: "ResizeObserver loop completed with undelivered notifications",
    });
    error?.({ error: null, message: "ResizeObserver loop limit exceeded" });
    expect(sent).toEqual([]);
    // A failure thrown is told, whatever its words.
    error?.({
      error: new Error("ResizeObserver loop in a component"),
      message: "Uncaught Error: ResizeObserver loop in a component",
    });
    error?.({ error: null, message: "Script error." });
    rejection?.({ reason: new Error("a promise refused") });
    expect(sent.map((item) => [item.kind, item.message])).toEqual([
      ["error", "ResizeObserver loop in a component"],
      ["error", "Script error."],
      ["rejection", "a promise refused"],
    ]);
  });
});

describe("a failure's report and the keepalive budget", () => {
  it("asks the browser to finish a report when the budget holds it", async () => {
    const asked: Array<RequestInit | undefined> = [];
    const send = (_url: RequestInfo | URL, init?: RequestInit) => {
      asked.push(init);
      return Promise.resolve(new Response("{}"));
    };
    postFailure(
      {
        kind: "error",
        message: "Cannot read properties of undefined",
        path: "/b/1",
      },
      send,
    );
    expect(asked[0]?.keepalive).toBe(true);
    await Promise.resolve();
  });

  it("sends without keepalive when changes already fill the budget", async () => {
    // Five reports of some 7 KB each would have filled the 16 KB once
    // set aside for them and refused a change beside them. With one
    // shared pool, a change that fills the budget leaves the report
    // ordinary: the change the person saw stays the one kept.
    expect(reserveKeepalive(KEEPALIVE_BUDGET_BYTES)).toBe(true);
    const asked: Array<RequestInit | undefined> = [];
    const send = (_url: RequestInfo | URL, init?: RequestInit) => {
      asked.push(init);
      return Promise.resolve(new Response("{}"));
    };
    postFailure(
      {
        kind: "error",
        message: "Cannot read properties of undefined",
        path: "/b/1",
      },
      send,
    );
    expect(asked[0]?.keepalive).toBeUndefined();
    await Promise.resolve();
    releaseKeepalive(KEEPALIVE_BUDGET_BYTES);
  });
});
