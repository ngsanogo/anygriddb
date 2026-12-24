/**
 * Tells the instance that this page failed, so its operator learns of it
 * (`apps/api/src/client-errors.ts`). The page reports to the server it came
 * from, and nowhere else: what failed and on which page, never what the
 * person was looking at.
 *
 * A few reports per page at most, each failure once: a page that fails in
 * a loop says so once. A report that cannot be sent is dropped.
 */
import { hasReason, unreached } from "./errors";
import {
  bodyBytes,
  releaseKeepalive,
  reserveKeepalive,
} from "./keepalive-budget";
import { NoFault } from "./no-fault";

export type FailureKind = "render" | "error" | "rejection";

export type FailureReport = {
  kind: FailureKind;
  message: string;
  stack?: string;
  path: string;
};

const MAX_REPORTS = 5;
const MAX_MESSAGE = 500;
const MAX_STACK = 6_000;

/**
 * Posts a report. Shares the browser's keepalive budget with changes
 * (`keepalive-budget.ts`): when the reservation fits, the report outlives
 * the page; when it does not (changes already in flight, or five large
 * reports together), it goes as an ordinary request and may be cut if
 * the page is already leaving — better than refusing a change the person
 * saw saved.
 */
export function postFailure(
  report: FailureReport,
  send: typeof fetch = fetch,
): void {
  const body = JSON.stringify(report);
  const size = bodyBytes(body);
  const keep = reserveKeepalive(size);
  void send("/api/client-errors", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    ...(keep ? { keepalive: true } : {}),
  })
    .catch(() => undefined)
    .finally(() => {
      if (keep) releaseKeepalive(size);
    });
}

function post(report: FailureReport): void {
  postFailure(report);
}

/**
 * Whether a failure is the page's own. A call the server refused, by any
 * of its doors, or could not be reached for is not: the server knows of
 * the first, and nothing can be sent during the second. Nor is what an
 * action throws to stop with nothing having failed (`NoFault`).
 */
export function isOwnFault(cause: unknown): boolean {
  return !(cause instanceof NoFault || unreached(cause) || hasReason(cause));
}

/** Makes a reporter with its own count of what it already told. */
export function failureReporter(
  send: (report: FailureReport) => void = post,
  path: () => string = () => window.location.pathname,
) {
  const told = new Set<string>();
  return function report(kind: FailureKind, cause: unknown): void {
    if (!isOwnFault(cause)) return;
    const message = (
      cause instanceof Error ? cause.message : String(cause)
    ).slice(0, MAX_MESSAGE);
    // One failure may be seen twice: where it is caught, then by the
    // window. It is told once.
    if (told.size >= MAX_REPORTS || told.has(message)) return;
    told.add(message);
    const stack = cause instanceof Error ? cause.stack : undefined;
    send({
      kind,
      message,
      ...(stack ? { stack: stack.slice(0, MAX_STACK) } : {}),
      path: path(),
    });
  };
}

/** The page's reporter. */
export const reportFailure = failureReporter();

/**
 * What the browser says through the window's errors that is no failure: a
 * size observer whose last changes wait for the next frame. Nothing was
 * thrown, and the page draws right; told as a failure, it filled the
 * operator's log with warnings.
 */
function isBrowserNotice(
  event: Pick<ErrorEvent, "error" | "message">,
): boolean {
  return event.error == null && event.message.startsWith("ResizeObserver loop");
}

/** Reports what no code caught: an error thrown, a promise refused. */
export function reportUncaught(
  target: Pick<Window, "addEventListener"> = window,
  report: typeof reportFailure = reportFailure,
): void {
  target.addEventListener("error", (event) => {
    if (isBrowserNotice(event)) return;
    report("error", event.error ?? event.message);
  });
  target.addEventListener("unhandledrejection", (event) => {
    report("rejection", event.reason);
  });
}
