import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { BUILD } from "../build-info.js";
import { logFault } from "../http.js";
import { serializeError } from "../logged-error.js";
import { createProcessLog, type ProcessLogLine } from "../process-log.js";
import {
  failureEvent,
  sendSentry,
  sentryRequest,
  type SentryEvent,
} from "./sentry.js";

const EVENT: SentryEvent = {
  timestamp: "2026-12-13T18:00:00.000Z",
  level: "error",
};
const DSN = "https://publickey@errors.example.com/12";

/** The event a request carries: the envelope's third line. */
function sentEvent(request: { body?: string } | undefined) {
  return JSON.parse(request?.body?.split("\n")[2] ?? "null") as SentryEvent & {
    event_id: string;
    release: string;
  };
}

/** What the process log keeps of one line the server writes as an error. */
async function loggedLine(
  thrown: unknown,
  url: string,
): Promise<ProcessLogLine> {
  const log = createProcessLog();
  const app = Fastify({
    logger: {
      stream: {
        write: (text: string) => {
          log.capture(text);
        },
      },
      serializers: {
        req: (request) => ({ method: request.method, url: request.url }),
        err: serializeError,
      },
    },
  });
  app.get("/*", async (request) => {
    logFault(request, thrown, "api request failed");
    return {};
  });
  await app.inject({ url, headers: { cookie: "session=s3cret" } });
  await app.close();
  const line = log.list({ level: "error", limit: 1 }).lines[0];
  if (!line) throw new Error("nothing was logged");
  return line;
}

describe("a Sentry-compatible store's address", () => {
  it("is the project's envelope, its key in a header alone", () => {
    const request = sentryRequest(
      DSN,
      EVENT,
      "aabbccdd-eeff-4011-8233-445566778899",
    );
    expect(request?.url).toBe("https://errors.example.com/api/12/envelope/");
    expect(request?.headers?.["x-sentry-auth"]).toContain(
      "sentry_key=publickey",
    );
    expect(request?.body).not.toContain("publickey");
    expect(sentEvent(request)).toMatchObject({
      event_id: "aabbccddeeff40118233445566778899",
      release: `anygriddb@${BUILD.version}`,
    });
  });

  it("keeps the path a store is served under: the project ends it", () => {
    expect(
      sentryRequest("https://k@desk.example.com/tools/errors/7", EVENT)?.url,
    ).toBe("https://desk.example.com/tools/errors/api/7/envelope/");
  });

  it("is none without HTTPS, a key, or a project", () => {
    for (const dsn of [
      "http://publickey@errors.example.com/12",
      "https://errors.example.com/12",
      "https://publickey@errors.example.com/",
      "errors.example.com",
    ]) {
      expect(sentryRequest(dsn, EVENT)).toBeUndefined();
    }
  });
});

describe("a failure told to the store", () => {
  it("says the kind, the code, the frames and the place, and no value", async () => {
    const cause = Object.assign(
      new TypeError("Key (email)=(ada@example.org) already exists."),
      { code: "23505", detail: "ada@example.org" },
    );
    const event = failureEvent(
      await loggedLine(
        new Error("could not keep ada@example.org", { cause }),
        "/api/v1/tables/00000000-0000-4000-8000-000000000001/records?q=ada",
      ),
    );
    expect(event).toMatchObject({
      level: "error",
      transaction: "GET /api/v1/tables/:id/records",
      logentry: { formatted: "api request failed" },
    });
    const [first, last] = event.exception?.values ?? [];
    expect(first).toMatchObject({ type: "TypeError", value: "23505" });
    expect(last).toMatchObject({ type: "Error", value: "api request failed" });
    // Sentry reads the frame that threw last.
    const thrownAt = last?.stacktrace?.frames.at(-1);
    expect(thrownAt).toMatchObject({
      filename: "apps/api/src/notify/sentry.test.ts",
      in_app: true,
    });
    expect(thrownAt?.lineno).toBeGreaterThan(0);
    expect(
      last?.stacktrace?.frames.some(
        (frame) => frame.filename?.startsWith("node_modules/") && !frame.in_app,
      ),
    ).toBe(true);
    const told = JSON.stringify(event);
    expect(told).not.toContain("example.org");
    expect(told).not.toContain("s3cret");
    expect(told).not.toContain("127.0.0.1");
  });

  it("goes by its procedure or its task before the request's path", () => {
    const line: ProcessLogLine = {
      seq: 1,
      time: "2026-12-13T18:00:00.000Z",
      level: "fatal",
      message: "trpc failed",
      code: "internal_error",
      procedure: "rows.list",
      request: { method: "GET", url: "/trpc/rows.list,views.list?…" },
    };
    expect(failureEvent(line)).toMatchObject({
      level: "fatal",
      transaction: "rows.list",
      tags: { code: "internal_error" },
    });
    const { procedure, request, ...rest } = line;
    expect(procedure && request).toBeDefined();
    expect(failureEvent({ ...rest, task: "purge" }).transaction).toBe(
      "task purge",
    );
    const bare = failureEvent(rest);
    expect(bare.logentry).toEqual({ formatted: "trpc failed" });
    expect(bare).not.toHaveProperty("transaction");
    expect(bare).not.toHaveProperty("exception");
  });

  it("tells two failures of one task in the same words", () => {
    const failed = (message: string) =>
      failureEvent({
        seq: 1,
        time: "2026-12-13T18:00:00.000Z",
        level: "error",
        message,
        task: "purge",
        error: { type: "DatabaseError", code: "42P01" },
      });
    const first = failed("Failed task 1250 (purge, 3.24ms, attempt 1 of 1)");
    expect(first).toEqual(failed("Failed task 1251 (purge, 9.01ms)"));
    expect(first.exception?.values).toEqual([
      { type: "DatabaseError", value: "42P01, background task failed" },
    ]);
  });

  it("leaves a line's own numbers out of the words a store groups by", () => {
    const { logentry } = failureEvent({
      seq: 1,
      time: "2026-12-13T18:00:00.000Z",
      level: "error",
      message: "listener lost (trying again in 114.5ms, try 3): Error 57P01",
    });
    expect(logentry?.formatted).toBe(
      "listener lost (trying again in …ms, try …): Error 57P01",
    );
  });

  it("keeps a frame that has no place, and drops what is none", () => {
    const event = failureEvent({
      seq: 1,
      time: "2026-12-13T18:00:00.000Z",
      level: "error",
      message: "job failed",
      error: {
        type: "TypeError",
        stack: [
          "    at async Promise.all (index 0)",
          "    at async file:///app/apps/api/src/jobs.ts:12:7",
          "    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)",
          "    and something else",
        ].join("\n"),
      },
    });
    expect(event.exception?.values[0]?.stacktrace?.frames).toEqual([
      {
        function: "process.processTicksAndRejections",
        filename: "node:internal/process/task_queues",
        lineno: 104,
        colno: 5,
        in_app: false,
      },
      { filename: "apps/api/src/jobs.ts", lineno: 12, colno: 7, in_app: true },
      { function: "Promise.all", in_app: false },
    ]);
  });

  it("is tested by a message that says it is one", async () => {
    let request: Parameters<Parameters<typeof sendSentry>[0]["send"]>[0] = {
      url: "",
      method: "GET",
    };
    const response = await sendSentry({
      secrets: { dsn: DSN },
      event: {
        id: "00000000-0000-4000-8000-000000000001",
        type: "test",
        at: "2026-11-15T18:00:00.000Z",
        subject: "test",
        fields: {},
      },
      allowPrivate: false,
      send: (sent) => {
        request = sent;
        return Promise.resolve({ status: 200, body: "" });
      },
    });
    expect(response.status).toBe(200);
    expect(sentEvent(request)).toMatchObject({
      level: "info",
      logentry: { formatted: "Test sent from AnyGridDB's administration" },
    });
  });
});
