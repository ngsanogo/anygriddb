import { DatabaseUnreachable, readWithin } from "@anygriddb/db";
import { describe, expect, it } from "vitest";
import { onStandIn } from "./postgres-stand-in.test-helpers.js";

const OPENING = "begin; set local statement_timeout = '15s'";
const one = { text: "select 1", values: [] };

describe("a read under its time limit", () => {
  it("opens its own transaction with its limit, in one message", async () => {
    const { failure, statements } = await onStandIn(
      () => undefined,
      (db) => readWithin(db, "15s", (run) => run(one)),
    );
    expect(failure).toBeNull();
    expect(statements).toEqual([OPENING, "select 1", "commit"]);
  });

  it("sets its limit in the transaction it is given, and leaves it open", async () => {
    const { failure, statements } = await onStandIn(
      () => undefined,
      (db) =>
        db.transaction().execute(async (tx) => {
          await readWithin(tx, "250ms", (run) => run(one));
          await readWithin(tx, "2min", (run) => run(one));
        }),
    );
    expect(failure).toBeNull();
    expect(statements).toEqual([
      "begin",
      "set local statement_timeout = '250ms'",
      "select 1",
      "set local statement_timeout = '2min'",
      "select 1",
      "commit",
    ]);
  });

  it("undoes its transaction when a statement is refused, and says the refusal", async () => {
    const { failure, statements, counted } = await onStandIn(
      (statement) =>
        statement === "select 1" ? { error: "57014" } : undefined,
      (db) => readWithin(db, "15s", (run) => run(one)),
    );
    expect(failure).toMatchObject({ code: "57014" });
    expect(statements).toEqual([OPENING, "select 1", "rollback"]);
    expect(counted).toBe(0);
  });

  it("undoes it when what reads fails by itself, or when it could not open", async () => {
    const boom = new Error("boom");
    const failed = await onStandIn(
      () => undefined,
      (db) => readWithin(db, "15s", () => Promise.reject(boom)),
    );
    expect(failed.failure).toBe(boom);
    expect(failed.statements).toEqual([OPENING, "rollback"]);
    const unopened = await onStandIn(
      (statement) => (statement === OPENING ? { error: "53300" } : undefined),
      (db) => readWithin(db, "15s", (run) => run(one)),
    );
    expect(unopened.failure).toMatchObject({ code: "53300" });
    expect(unopened.statements).toEqual([OPENING, "rollback"]);
  });

  it("says the database is out of reach when its connection ends under it", async () => {
    const { failure, statements, counted } = await onStandIn(
      (statement) => (statement === "select 1" ? { end: "reset" } : undefined),
      (db) => readWithin(db, "15s", (run) => run(one)),
    );
    // The rollback has nothing left to undo, and fails too: the failure
    // that ended the read is the one said, the connection counted once.
    expect(failure).toBeInstanceOf(DatabaseUnreachable);
    expect(statements).toEqual([OPENING, "select 1"]);
    expect(counted).toBe(1);
  });

  it("refuses a limit that is not a duration, before anything is sent", async () => {
    for (const limit of ["15", "15 s", "1h", "15s'; drop table users; --"]) {
      const { failure, statements } = await onStandIn(
        () => undefined,
        (db) => readWithin(db, limit, (run) => run(one)),
      );
      expect(failure, limit).toMatchObject({ message: "Invalid timeout" });
      expect(statements, limit).toEqual([]);
    }
  });
});
