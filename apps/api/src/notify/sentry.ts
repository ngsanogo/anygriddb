/**
 * What a Sentry-compatible store is sent (ADR 0202): a failure of this
 * process as its log keeps it, which is never its message nor a value.
 */
import { randomUUID } from "node:crypto";
import { AppError, sentrySecretsSchema } from "@anygriddb/core";
import { BUILD } from "../build-info.js";
import type { ProcessLogFailure, ProcessLogLine } from "../process-log.js";
import type {
  Outbound,
  OutboundRequest,
  OutboundResponse,
} from "./outbound.js";
import type { NotifyPayload } from "./providers/webhook.js";

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;

type Frame = {
  function?: string;
  filename?: string;
  lineno?: number;
  colno?: number;
  in_app?: boolean;
};

export type SentryEvent = {
  timestamp: string;
  level: "info" | "error" | "fatal";
  transaction?: string;
  logentry?: { formatted: string };
  exception?: {
    values: Array<{
      type: string;
      value: string;
      stacktrace?: { frames: Frame[] };
    }>;
  };
  tags?: Record<string, string>;
  extra?: Record<string, string | number>;
};

/**
 * A DSN's parts: `https://key@host/12`, or `https://key@host/path/12` for
 * a store served under a path, whose project ends the address.
 */
function readDsn(dsn: string): { store: string; key: string } | undefined {
  if (!URL.canParse(dsn)) return undefined;
  const url = new URL(dsn);
  const steps = url.pathname.split("/").filter((step) => step !== "");
  const project = steps.pop();
  if (!project || !url.username || url.protocol !== "https:") return undefined;
  const under = steps.map((step) => `/${step}`).join("");
  return {
    store: `${url.origin}${under}/api/${project}/envelope/`,
    key: decodeURIComponent(url.username),
  };
}

/** One event as the request that posts it. The key stays in a header. */
export function sentryRequest(
  dsn: string,
  event: SentryEvent,
  eventId: string = randomUUID(),
): OutboundRequest | undefined {
  const target = readDsn(dsn);
  if (!target) return undefined;
  const id = eventId.replaceAll("-", "");
  const payload = {
    event_id: id,
    platform: "node",
    release: `anygriddb@${BUILD.version}`,
    sdk: { name: "anygriddb", version: BUILD.version },
    ...event,
  };
  return {
    url: target.store,
    method: "POST",
    headers: {
      "content-type": "application/x-sentry-envelope",
      "x-sentry-auth": `Sentry sentry_version=7, sentry_client=anygriddb/${BUILD.version}, sentry_key=${target.key}`,
    },
    body: [
      { event_id: id, sent_at: new Date().toISOString() },
      { type: "event", content_type: "application/json" },
      payload,
    ]
      .map((part) => JSON.stringify(part))
      .join("\n"),
  };
}

/** A file of the stack from the install's own root, and whether it is ours. */
function sourceFile(location: string): { filename: string; ours: boolean } {
  if (location.startsWith("node:")) return { filename: location, ours: false };
  const path = location.replace(/^file:\/\//, "");
  const library = path.lastIndexOf("/node_modules/");
  if (library !== -1) return { filename: path.slice(library + 1), ours: false };
  for (const folder of ["/apps/", "/packages/"]) {
    const start = path.indexOf(folder);
    if (start !== -1) return { filename: path.slice(start + 1), ours: true };
  }
  return { filename: path.slice(path.lastIndexOf("/") + 1), ours: false };
}

/** One line of a stack: `at name (file:line:column)`, or without a name. */
function frame(line: string): Frame | undefined {
  const text = line.trim();
  if (!text.startsWith("at ")) return undefined;
  const said = text.slice(3);
  const open = said.endsWith(")") ? said.lastIndexOf(" (") : -1;
  const name = (open === -1 ? "" : said.slice(0, open)).replace(/^async /, "");
  const place =
    open === -1 ? said.replace(/^async /, "") : said.slice(open + 2, -1);
  const parts = place.split(":");
  const colno = Number(parts.pop());
  const lineno = Number(parts.pop());
  if (!Number.isInteger(colno) || !Number.isInteger(lineno)) {
    // `Promise.all (index 0)`, or native code: a name with no place.
    return { function: name || place, in_app: false };
  }
  const { filename, ours } = sourceFile(parts.join(":"));
  return {
    ...(name ? { function: name } : {}),
    filename,
    lineno,
    colno,
    in_app: ours,
  };
}

/**
 * A failure and its causes, the first cause first as Sentry reads them.
 * `said` stands for the message, which is not kept: the code, and for the
 * failure itself the words of the log line it was written with.
 */
function exceptions(
  failure: ProcessLogFailure,
  said: string,
): NonNullable<SentryEvent["exception"]>["values"] {
  const frames = (failure.stack ?? "")
    .split("\n")
    .flatMap((line) => frame(line) ?? [])
    .reverse();
  return [
    ...(failure.cause
      ? exceptions(failure.cause, failure.cause.code ?? "")
      : []),
    {
      type: failure.type,
      value: said,
      ...(frames.length > 0 ? { stacktrace: { frames } } : {}),
    },
  ];
}

/**
 * What failed: the procedure, the background task, or the request by its
 * method and its path, whose ids are left out so that one fault on two
 * rows is told as one.
 */
function placeOf(line: ProcessLogLine): string | undefined {
  if (line.procedure) return line.procedure;
  if (line.task) return `task ${line.task}`;
  if (!line.request) return undefined;
  const [path = ""] = line.request.url.split("?");
  return `${line.request.method} ${path.replace(UUID, ":id")}`;
}

/** A line the log wrote as an error, as the event the store receives. */
export function failureEvent(line: ProcessLogLine): SentryEvent {
  const place = placeOf(line);
  // A store groups by these words: a line's own numbers (a job's, the time
  // until it is tried again) would make each failure an issue of its own.
  const words = line.task
    ? "background task failed"
    : line.message.replace(/\b\d+(?:\.\d+)?(?=ms\b|\b)/g, "…");
  const said = line.error?.code ? `${line.error.code}, ${words}` : words;
  return {
    timestamp: line.time,
    level: line.level === "fatal" ? "fatal" : "error",
    ...(place ? { transaction: place } : {}),
    logentry: { formatted: words },
    ...(line.error
      ? { exception: { values: exceptions(line.error, said) } }
      : {}),
    tags: {
      ...(line.code ? { code: line.code } : {}),
      ...(BUILD.commit ? { commit: BUILD.commit.slice(0, 12) } : {}),
    },
  };
}

/** The test an administrator asks for, through the same transport. */
export function sendSentry(input: {
  config?: unknown;
  secrets: unknown;
  event: NotifyPayload;
  send: Outbound;
  allowPrivate: boolean;
  mail?: unknown;
}): Promise<OutboundResponse> {
  const { dsn } = sentrySecretsSchema.parse(input.secrets);
  const request = sentryRequest(
    dsn,
    {
      timestamp: input.event.at,
      level: "info",
      logentry: { formatted: "Test sent from AnyGridDB's administration" },
    },
    input.event.id,
  );
  if (!request) throw new AppError("invalid_notify_target");
  return input.send(request, input.allowPrivate);
}
