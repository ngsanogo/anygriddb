/**
 * What a client does is no fault of the server, nor an error an operator
 * is alerted on. One that goes away while its answer is being made (a tab
 * closed, a phone's network lost): the answer's stream closes under it,
 * and that is `request_closed` (499) on an info line, as a read left
 * mid-way is. One that sends a procedure a body it does not read: 415.
 */
import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { connect } from "node:net";
import type { Database } from "@tableurdb/db";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readEnv } from "./env.js";
import { createFileStore } from "./files/index.js";
import { processLog } from "./process-log.js";
import { recordingBus } from "./realtime/recording-bus.test-helpers.js";
import { createApp } from "./server.js";
import { createTestDatabase } from "./test-database.js";

describe("a client's own doing", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let app: FastifyInstance;
  let port = 0;

  beforeAll(async () => {
    const created = await createTestDatabase("request_closed");
    db = created.db;
    close = created.close;
    const env = readEnv({
      DATABASE_URL: created.url,
      AUTH_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      PUBLIC_URL: "https://grid.example.org",
    });
    app = await createApp({
      env,
      db,
      bus: recordingBus().bus,
      files: createFileStore(env),
    });
    port = Number(
      new URL(await app.listen({ host: "127.0.0.1", port: 0 })).port,
    );
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await close?.();
  });

  /** How many lines the process holds, at a level and above, that say it. */
  const count = (level: "info" | "error", query?: string) =>
    processLog.list({ level, limit: 1, ...(query ? { query } : {}) }).total;

  /**
   * Sends a whole request that takes the server a while (a password is
   * checked, an unknown address's too), and leaves once the server has
   * read it.
   */
  async function leaveBeforeTheAnswer(): Promise<void> {
    const body = JSON.stringify({
      email: "nobody@example.org",
      password: "not a password anyone has",
    });
    // Once the server has read the whole body, the client leaves: before
    // that, the request is one that never arrived.
    const read = new Promise<void>((resolve) => {
      app.server.once("request", (request: IncomingMessage) => {
        request.once("end", () => {
          resolve();
        });
      });
    });
    const socket = connect(port, "127.0.0.1", () => {
      socket.write(
        [
          "POST /trpc/auth.login HTTP/1.1",
          "Host: 127.0.0.1",
          "Content-Type: application/json",
          // The answer then goes out through a compressing stream.
          "Accept-Encoding: br, gzip",
          `Content-Length: ${String(Buffer.byteLength(body))}`,
          "",
          body,
        ].join("\r\n"),
      );
    });
    await read;
    socket.destroy();
  }

  it("refuses a form sent to a procedure with 415, and logs no error", async () => {
    const errors = count("error");
    const boundary = "x-boundary";
    const form = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="email"',
      "",
      "nobody@example.org",
      `--${boundary}--`,
      "",
    ].join("\r\n");
    for (const [type, payload] of [
      [`multipart/form-data; boundary=${boundary}`, form],
      ["multipart/form-data", "nothing of a form"],
      ["application/x-www-form-urlencoded", "email=nobody%40example.org"],
    ] as const) {
      for (const url of ["/trpc/auth.login", "/trpc/auth.logout"]) {
        const answer = await app.inject({
          method: "POST",
          url,
          headers: { "content-type": type },
          payload,
        });
        expect(answer.statusCode).toBe(415);
        expect(answer.json()).toMatchObject({ code: "request_rejected" });
      }
    }
    // The same call in JSON reaches its procedure.
    const wrong = await app.inject({
      method: "POST",
      url: "/trpc/auth.login",
      headers: { "content-type": "application/json; charset=utf-8" },
      payload: JSON.stringify({
        email: "nobody@example.org",
        password: "not a password anyone has",
      }),
    });
    expect(wrong.statusCode).toBe(401);
    expect(count("error")).toBe(errors);
  });

  it("logs request_closed at info, and no error", async () => {
    const before = {
      closed: count("info", "request_closed"),
      errors: count("error"),
    };
    const since = () => ({
      closed: count("info", "request_closed") - before.closed,
      errors: count("error") - before.errors,
    });
    await leaveBeforeTheAnswer();
    // Whichever the server writes, it writes it once it has made the answer.
    await vi.waitFor(
      () => {
        const now = since();
        expect(now.closed + now.errors).toBeGreaterThan(0);
      },
      { timeout: 10_000 },
    );
    expect(since()).toEqual({ closed: 1, errors: 0 });
  });
});
