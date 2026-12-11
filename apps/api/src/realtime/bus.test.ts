import { ANSWER_MS, createDb, POOL_WAIT_MS } from "@anygriddb/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { postgresStandIn } from "../data/postgres-stand-in.test-helpers.js";
import { PgBus } from "./bus.js";

type StandIn = Awaited<ReturnType<typeof postgresStandIn>>;

const turn = () =>
  new Promise<void>((next) => {
    setImmediate(next);
  });

async function until(met: () => boolean): Promise<void> {
  while (!met()) await turn();
}

const asked = (server: StandIn, words: string) =>
  until(() => server.statements.some((statement) => statement.includes(words)));

describe("the bus, when PostgreSQL takes a statement and says nothing", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives up a publication with its connection, and whoever waits for it goes on", async () => {
    const server = await postgresStandIn((statement) =>
      statement.includes("pg_notify") ? { silent: true } : undefined,
    );
    const { pool, close } = createDb(server.url);
    const logged: string[] = [];
    const bus = new PgBus(pool, server.url, (_error, message) =>
      logged.push(message),
    );
    try {
      const published = bus.publish("grid:a", "{}").then(() => "published");
      await asked(server, "pg_notify");
      await vi.advanceTimersByTimeAsync(ANSWER_MS - 1);
      expect(await Promise.race([published, Promise.resolve("waiting")])).toBe(
        "waiting",
      );
      expect(server.open()).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(await published).toBe("published");
      expect(logged).toEqual(["realtime publish failed"]);
      await until(() => server.open() === 0);
    } finally {
      await bus.close();
      await close();
      await server.close();
    }
  });

  it("does not listen on a connection whose server never says it listens", async () => {
    const server = await postgresStandIn((statement) =>
      statement.startsWith("LISTEN") ? { silent: true } : undefined,
    );
    const { pool, close } = createDb(server.url);
    const bus = new PgBus(pool, server.url, () => undefined);
    try {
      const started = bus.start().then(
        () => "listening",
        () => "refused",
      );
      await asked(server, "LISTEN");
      await vi.advanceTimersByTimeAsync(POOL_WAIT_MS - 1);
      expect(await Promise.race([started, Promise.resolve("waiting")])).toBe(
        "waiting",
      );
      await vi.advanceTimersByTimeAsync(1);
      expect(await started).toBe("refused");
      expect(bus.listening()).toBe(false);
      await until(() => server.open() === 0);
    } finally {
      await bus.close();
      await close();
      await server.close();
    }
  });
});
