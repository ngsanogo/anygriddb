import {
  ANSWER_GRACE_MS,
  ANSWER_MS,
  answeredWithin,
  createDb,
  type Database,
  DatabaseUnreachable,
  readWithin,
  runStatement,
  statementsWithin,
} from "@anygriddb/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  postgresStandIn,
  type StandInAnswer,
} from "./postgres-stand-in.test-helpers.js";

const one = { text: "select 1", values: [] };
const two = { text: "select 2", values: [] };
const SILENT: StandInAnswer = { silent: true };
const unanswered = (statement: string) =>
  statement === "select 1" ? SILENT : undefined;

type StandIn = Awaited<ReturnType<typeof postgresStandIn>>;

/** The server has the statement: what follows is its silence. */
async function received(server: StandIn, statement: string): Promise<void> {
  while (!server.statements.includes(statement)) {
    await new Promise<void>((next) => {
      setImmediate(next);
    });
  }
}

/**
 * What `work` meets once the server has `statement` and says nothing:
 * still waiting just before `limitMs`, and what it failed with at it.
 */
async function leftUnanswered(
  work: (db: Database) => Promise<unknown>,
  limitMs: number,
  script: (statement: string) => StandInAnswer | undefined = unanswered,
) {
  const server = await postgresStandIn(script);
  const onUnreachable = vi.fn();
  const { db, close } = createDb(server.url, { onUnreachable });
  try {
    const asked = work(db).then(
      () => null,
      (error: unknown) => error,
    );
    await received(server, "select 1");
    await vi.advanceTimersByTimeAsync(limitMs - 1);
    const before = await Promise.race([asked, Promise.resolve("waiting")]);
    await vi.advanceTimersByTimeAsync(1);
    const failure = await asked;
    // The pool has another connection for whoever comes next.
    await runStatement(db, two);
    return {
      before,
      failure,
      counted: onUnreachable.mock.calls.length,
      opened: server.opened(),
      statements: [...server.statements],
    };
  } finally {
    await close();
    await server.close();
  }
}

describe("a statement the server leaves unanswered", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is given up at the pool's limit and its grace, with its connection", async () => {
    const met = await leftUnanswered((db) => runStatement(db, one), ANSWER_MS);
    expect(ANSWER_MS).toBe(65_000);
    expect(met.before).toBe("waiting");
    expect(met.failure).toBeInstanceOf(DatabaseUnreachable);
    expect(met.failure).toMatchObject({
      cause: { name: "Unanswered", code: "ETIMEDOUT" },
    });
    expect(met.counted).toBe(1);
    expect(met.opened).toBe(2);
  });

  it("is given up at a read's own limit and the grace", async () => {
    const met = await leftUnanswered(
      (db) => readWithin(db, "15s", (run) => run(one)),
      15_000 + ANSWER_GRACE_MS,
    );
    expect(met.before).toBe("waiting");
    expect(met.failure).toBeInstanceOf(DatabaseUnreachable);
    expect(met.counted).toBe(1);
    // Nothing more is sent on a connection that was ended: no rollback.
    expect(met.statements).toEqual([
      "begin; set local statement_timeout = '15s'",
      "select 1",
      "select 2",
    ]);
  });

  it("is given up at the limit a read sets in the transaction it is given", async () => {
    const met = await leftUnanswered(
      (db) =>
        db
          .transaction()
          .execute((tx) => readWithin(tx, "2s", (run) => run(one))),
      2_000 + ANSWER_GRACE_MS,
    );
    expect(met.before).toBe("waiting");
    expect(met.failure).toBeInstanceOf(DatabaseUnreachable);
    expect(met.counted).toBe(1);
    expect(met.statements).toEqual([
      "begin",
      "set local statement_timeout = '2s'",
      "select 1",
      "select 2",
    ]);
  });

  it("is waited for as long as the statements given more time on the server", async () => {
    const met = await leftUnanswered(
      (db) =>
        db
          .transaction()
          .execute((tx) =>
            statementsWithin(tx, "10min", () => runStatement(tx, one)),
          ),
      600_000 + ANSWER_GRACE_MS,
    );
    expect(met.before).toBe("waiting");
    expect(met.failure).toBeInstanceOf(DatabaseUnreachable);
    expect(met.statements.slice(0, 3)).toEqual([
      "begin",
      "set local statement_timeout = '10min'",
      "select 1",
    ]);
  });

  it("is given up at the limit its caller gives it", async () => {
    const met = await leftUnanswered(
      (db) => answeredWithin(2_000, () => runStatement(db, one)),
      2_000,
    );
    expect(met.before).toBe("waiting");
    expect(met.failure).toBeInstanceOf(DatabaseUnreachable);
    expect(met.opened).toBe(2);
  });

  it("is given up when it is a cursor's read", async () => {
    const met = await leftUnanswered(
      (db) =>
        readWithin(db, "15s", async (_run, stream) => {
          const rows: unknown[] = [];
          for await (const chunk of stream(one, 10)) rows.push(...chunk);
          return rows;
        }),
      15_000 + ANSWER_GRACE_MS,
    );
    expect(met.before).toBe("waiting");
    expect(met.failure).toBeInstanceOf(DatabaseUnreachable);
    expect(met.failure).toMatchObject({ cause: { name: "Unanswered" } });
    expect(met.counted).toBe(1);
    expect(met.opened).toBe(2);
  });

  it("refuses a limit PostgreSQL would not read, before anything is sent", async () => {
    const server = await postgresStandIn(() => undefined);
    const { db, close } = createDb(server.url);
    try {
      for (const timeout of ["15", "15 s", "1h", "s", "15s; select 1"]) {
        expect(() =>
          statementsWithin(db, timeout, () => runStatement(db, one)),
        ).toThrow("Invalid timeout");
      }
      expect(server.statements).toEqual([]);
    } finally {
      await close();
      await server.close();
    }
  });
});

describe("a statement the server answers", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("leaves its connection as it was, however long the next one takes to come", async () => {
    const server = await postgresStandIn(() => undefined);
    const onUnreachable = vi.fn();
    const { db, close } = createDb(server.url, { onUnreachable });
    try {
      await db.connection().execute(async (held) => {
        await runStatement(held, one);
        await vi.advanceTimersByTimeAsync(ANSWER_MS * 2);
        await runStatement(held, two);
      });
      expect(server.statements).toEqual(["select 1", "select 2"]);
      expect(server.opened()).toBe(1);
      expect(onUnreachable).not.toHaveBeenCalled();
    } finally {
      await close();
      await server.close();
    }
  });

  it("says the statement's own failure, not that the server is out of reach", async () => {
    const server = await postgresStandIn((statement) =>
      statement === "select 1" ? { error: "57014" } : undefined,
    );
    const onUnreachable = vi.fn();
    const { db, close } = createDb(server.url, { onUnreachable });
    try {
      await expect(runStatement(db, one)).rejects.toMatchObject({
        code: "57014",
      });
      await runStatement(db, two);
      expect(server.opened()).toBe(1);
      expect(onUnreachable).not.toHaveBeenCalled();
    } finally {
      await close();
      await server.close();
    }
  });
});
