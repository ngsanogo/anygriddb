import { POOL_WAIT_MS } from "@anygriddb/db";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { describe, expect, it } from "vitest";
import { quietError } from "../logged-error.js";
import { openQueuePool, queueLogger } from "./worker.js";

/** The lines the queue's logger writes, as `[level, fields, message]`. */
function recorded() {
  const lines: Array<[string, Record<string, unknown>, string]> = [];
  const write =
    (level: string) => (fields: Record<string, unknown>, message: string) => {
      lines.push([level, fields, message]);
    };
  const logger = queueLogger({
    error: write("error"),
    warn: write("warn"),
    info: write("info"),
    debug: write("debug"),
  });
  return { lines, logger };
}

describe("the queue's pool", () => {
  it("waits for a connection at most as long as a request does", async () => {
    const pool = openQueuePool("postgres://ag:ag@127.0.0.1:1/ag", {
      max: 1,
      connectionTimeoutMillis: 0,
    });
    expect(pool.options.connectionTimeoutMillis).toBe(POOL_WAIT_MS);
    await pool.end();
  });

  it("gives up on a database that accepts the connection and never signs in", async () => {
    const sockets: Socket[] = [];
    const server = createServer((socket) => {
      sockets.push(socket);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const { port } = server.address() as AddressInfo;
    const pool = openQueuePool(
      `postgres://ag:ag@127.0.0.1:${String(port)}/ag`,
      { max: 1 },
      200,
    );
    pool.on("error", () => undefined);
    const started = Date.now();
    await expect(pool.query("select 1")).rejects.toThrow(/timeout/i);
    expect(Date.now() - started).toBeLessThan(5_000);
    await pool.end();
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });
});

describe("a line of the queue", () => {
  it("does not quote the failure it speaks of", () => {
    const { lines, logger } = recorded();
    const error = Object.assign(
      new Error("connect ECONNREFUSED 192.0.2.5:5432"),
      { code: "ECONNREFUSED" },
    );
    logger.error(`Worker exited with error: ${String(error)}`, { error });
    logger.error(`Error occurred releasing client: ${error.stack ?? ""}`, {
      error,
    });
    expect(lines.map(([level, , message]) => [level, message])).toEqual([
      ["error", "Worker exited with error: Error: Error ECONNREFUSED"],
      ["error", "Error occurred releasing client: Error: Error ECONNREFUSED"],
    ]);
    expect(lines[0]?.[1].err).toMatchObject({ code: "ECONNREFUSED" });
    expect(JSON.stringify(lines)).not.toContain("192.0.2.5");
  });

  it("names the task that failed, and leaves what it was given", () => {
    const { lines, logger } = recorded();
    const error = quietError(new TypeError("ada@example.org is no row"));
    logger.error(
      `Failed task 7 (purge, 3.1ms) with error '${error.message}':\n${error.stack ?? ""}`,
      {
        error,
        job: { task_identifier: "purge", payload: { to: "ada@example.org" } },
      },
    );
    const [, fields, message] = lines[0] ?? [];
    expect(message).toBe("Failed task 7 (purge, 3.1ms) with error 'TypeError'");
    expect(fields).toMatchObject({ task: "purge", err: { type: "TypeError" } });
    expect(JSON.stringify(lines)).not.toContain("ada@example.org");
  });

  it("is left as it is when it speaks of no failure", () => {
    const { lines, logger } = recorded();
    logger.info("Worker connected and looking for jobs...");
    logger.warn("Your job batch size is small");
    logger.debug("Found task purge");
    expect(lines.map(([level, , message]) => [level, message])).toEqual([
      ["info", "Worker connected and looking for jobs..."],
      ["warn", "Your job batch size is small"],
      ["debug", "Found task purge"],
    ]);
    expect(lines[0]?.[1]).not.toHaveProperty("task");
  });
});
