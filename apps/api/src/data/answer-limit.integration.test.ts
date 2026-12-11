/**
 * The pool's limit on an answer, on PostgreSQL itself: the server is busy
 * for longer than its caller waits, which is all the caller can tell of
 * one that froze.
 */
import {
  answeredWithin,
  type Database,
  DatabaseUnreachable,
  runStatement,
  statementsWithin,
} from "@anygriddb/db";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test-database.js";

const busy = { text: "select pg_sleep(20)", values: [] };
const limit = { text: "show statement_timeout", values: [] };

describe("a statement PostgreSQL does not answer in time", () => {
  let db: Database;
  let pool: pg.Pool;
  let owner: pg.Pool;
  let close: (() => Promise<void>) | undefined;

  /** The statements of this database the server is still busy with. */
  const stillBusy = async () => {
    const { rows } = await owner.query<{ pid: number }>(
      `select pid from pg_stat_activity
        where datname = current_database() and query = $1`,
      [busy.text],
    );
    return rows.map((row) => row.pid);
  };

  beforeAll(async () => {
    const created = await createTestDatabase("answer_limit");
    db = created.db;
    pool = created.pool;
    owner = created.owner.pool;
    close = created.close;
  });

  // PostgreSQL goes on with a statement whose caller has left: nothing
  // tells it before it answers. Left to sleep, each would keep its
  // transaction open for its 20 s, and hold back what the other tests on
  // this server wait for (the horizon the trail is read up to).
  afterEach(async () => {
    for (const pid of await stillBusy()) {
      await owner.query("select pg_terminate_backend($1, 5000)", [pid]);
    }
  });

  afterAll(async () => {
    await close?.();
  });

  it("is given up with its connection, and the pool serves the next one", async () => {
    const before = Date.now();
    const failure: unknown = await answeredWithin(300, () =>
      runStatement(db, busy),
    ).then(
      () => null,
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(DatabaseUnreachable);
    expect(failure).toMatchObject({
      cause: { name: "Unanswered", code: "ETIMEDOUT" },
    });
    expect(Date.now() - before).toBeLessThan(5_000);
    // The connection is gone from the pool, not given back to it.
    expect(pool.totalCount).toBe(pool.idleCount);
    expect(
      await runStatement(db, { text: "select 1 as one", values: [] }),
    ).toEqual([{ one: 1 }]);
  });

  it("ends the transaction it was sent in, which keeps nothing", async () => {
    const written = {
      text: `insert into rate_windows ("key", window_start, hits) values ('answer-limit', now(), 1)`,
      values: [],
    };
    const failure: unknown = await db
      .transaction()
      .execute(async (tx) => {
        await runStatement(tx, written);
        await answeredWithin(300, () => runStatement(tx, busy));
      })
      .then(
        () => null,
        (error: unknown) => error,
      );
    expect(failure).toBeInstanceOf(DatabaseUnreachable);
    expect(
      await runStatement(db, {
        text: `select count(*)::int as kept from rate_windows where "key" = 'answer-limit'`,
        values: [],
      }),
    ).toEqual([{ kept: 0 }]);
  });

  it("gives a transaction's statements the time asked for them, on the server too", async () => {
    const inside = await db
      .transaction()
      .execute((tx) =>
        statementsWithin(tx, "2min", () => runStatement(tx, limit)),
      );
    expect(inside).toEqual([{ statement_timeout: "2min" }]);
    expect(await runStatement(db, limit)).toEqual([
      { statement_timeout: "1min" },
    ]);
  });

  it("leaves the server busy with nothing once each case has ended", async () => {
    expect(await stillBusy()).toEqual([]);
  });
});
