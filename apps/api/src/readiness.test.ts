import { createDb } from "@anygriddb/db";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { postgresStandIn } from "./data/postgres-stand-in.test-helpers.js";
import { migrationsCurrent, readinessProbe } from "./readiness.js";

describe("readiness", () => {
  it("is ready when the database answers, whatever realtime does", async () => {
    const probe = readinessProbe({
      ping: () => Promise.resolve(1),
      listening: () => false,
    });
    expect(await probe()).toEqual({
      ok: true,
      database: true,
      realtime: false,
    });
  });

  it("is not ready when the database fails or answers too late", async () => {
    const failing = readinessProbe({
      ping: () => Promise.reject(new Error("connection refused")),
      listening: () => true,
    });
    expect(await failing()).toEqual({
      ok: false,
      database: false,
      realtime: true,
    });
    // Every connection is taken: the ping never gets one.
    const waiting = readinessProbe({
      ping: () => new Promise(() => undefined),
      listening: () => true,
      withinMs: 10,
    });
    expect((await waiting()).ok).toBe(false);
  });

  it("stays ready without a migration check, and not ready when one is behind", async () => {
    const current = readinessProbe({
      ping: () => Promise.resolve(1),
      listening: () => true,
      migrations: () => Promise.resolve(true),
    });
    expect(await current()).toEqual({
      ok: true,
      database: true,
      realtime: true,
      migrations: true,
    });
    const behind = readinessProbe({
      ping: () => Promise.resolve(1),
      listening: () => true,
      migrations: () => Promise.resolve(false),
    });
    expect(await behind()).toMatchObject({ ok: false, migrations: false });
    expect(
      migrationsCurrent(
        ["0000_identity_catalog"],
        ["0000_identity_catalog", "0109_instance_integrations"],
      ),
    ).toBe(false);
    expect(
      migrationsCurrent(
        ["0000_identity_catalog", "0109_instance_integrations"],
        ["0109_instance_integrations"],
      ),
    ).toBe(true);
  });

  it("asks the database once a second at most", async () => {
    let pings = 0;
    let clock = 0;
    const probe = readinessProbe({
      ping: () => {
        pings += 1;
        return Promise.resolve(1);
      },
      listening: () => true,
      now: () => clock,
    });
    await Promise.all([probe(), probe(), probe()]);
    expect(pings).toBe(1);
    clock = 1_500;
    await probe();
    expect(pings).toBe(2);
  });
});

describe("readiness, when PostgreSQL takes the question and says nothing", () => {
  // The clock is the test's own. On the machine's, the limit would also
  // be the time the statement that answers has to open its connection and
  // come back: a busy machine does not always give it that.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const silentOn = (words: string) => (statement: string) =>
    statement.includes(words) ? ({ silent: true } as const) : undefined;

  /** What the sockets hold is read, the clock standing still. */
  async function until(reached: () => boolean): Promise<void> {
    while (!reached()) {
      await new Promise<void>((next) => {
        setImmediate(next);
      });
    }
  }

  it.each([
    ["the ping", "select 1", { ok: false, database: false, migrations: true }],
    [
      "the migrations read",
      "schema_migrations",
      { ok: false, database: true, migrations: false },
    ],
  ])(
    "is not ready at its limit, and gives up %s with its connection",
    async (_what, words, said) => {
      const server = await postgresStandIn(silentOn(words));
      const { db, close } = createDb(server.url);
      try {
        let answered = 0;
        const probe = readinessProbe({
          ping: async () => {
            await sql`select 1`.execute(db);
            answered += 1;
          },
          listening: () => true,
          migrations: async () => {
            await sql`select name from schema_migrations`.execute(db);
            answered += 1;
            return true;
          },
          withinMs: 40,
        });
        const asked = probe();
        // One has its answer; the server has the other, and says nothing.
        await until(() => answered === 1 && server.statements.length === 2);
        await vi.advanceTimersByTimeAsync(39);
        expect(await Promise.race([asked, Promise.resolve("waiting")])).toBe(
          "waiting",
        );
        await vi.advanceTimersByTimeAsync(1);
        expect(await asked).toMatchObject(said);
        // The one that answered keeps its connection; the other's is
        // closed, where the pool's own limit would hold it a minute more.
        await vi.waitFor(() => {
          expect(server.open()).toBe(1);
        });
        expect(server.opened()).toBe(2);
      } finally {
        // The server first: a statement it still held would hold the
        // pool's close, and the test would end on its own time limit.
        await server.close();
        await close();
      }
    },
  );

  it("leaves the connection of a ping that was answered", async () => {
    const server = await postgresStandIn(() => undefined);
    const { db, close } = createDb(server.url);
    try {
      let clock = 0;
      const probe = readinessProbe({
        ping: () => sql`select 1`.execute(db),
        listening: () => true,
        withinMs: 40,
        now: () => clock,
      });
      expect((await probe()).ok).toBe(true);
      await vi.advanceTimersByTimeAsync(80);
      clock = 1_500;
      expect((await probe()).ok).toBe(true);
      expect(server.statements).toEqual(["select 1", "select 1"]);
      expect(server.opened()).toBe(1);
      expect(server.open()).toBe(1);
    } finally {
      await close();
      await server.close();
    }
  });
});
