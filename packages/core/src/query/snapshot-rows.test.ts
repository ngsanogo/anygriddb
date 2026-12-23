import { describe, expect, it } from "vitest";
import {
  buildCopiedStatus,
  buildPlacesInRange,
  buildPositionsAfter,
  buildRowIdsBySeq,
  buildRowSeqs,
  buildSnapshotForeignKeys,
  buildSnapshotJunction,
  buildSnapshotKeys,
  MAX_SNAPSHOT_LINK_PAIRS,
} from "./snapshot-rows";
import {
  expectTablesChecked,
  outcome,
} from "./statement-builders.test-helpers";

const USER = "11111111-1111-4111-8111-111111111111";
const TABLE = "22222222-2222-4222-8222-222222222222";
const ROW = "33333333-3333-4333-8333-333333333333";

describe("a snapshot's rows, by sequence number", () => {
  it("reads the next rows of a table past a number, with their place", () => {
    const statement = buildSnapshotKeys({
      table: "t_tasks",
      after: "1000",
      limit: 1000,
    });
    expect(statement.text).toBe(
      `select "id", "tableurdb_seq"::text as "seq", "tableurdb_position"::text as "position" from "t_tasks" where "tableurdb_seq" > $1::bigint order by "tableurdb_seq" limit $2`,
    );
    expect(statement.values).toEqual(["1000", 1000]);
    expect(buildRowSeqs({ table: "t_tasks", ids: [ROW] }).values).toEqual([
      [ROW],
    ]);
    expect(buildRowIdsBySeq({ table: "t_tasks", seqs: ["7"] })).toEqual({
      text: 'select "id"::text as "id", "tableurdb_seq"::text as "seq" from "t_tasks" where "tableurdb_seq" = any($1::bigint[])',
      values: [["7"]],
    });
    expect(buildPositionsAfter({ table: "t_tasks" })).toEqual({
      text: "select tableurdb_advance_row_place($1::text)",
      values: ["t_tasks"],
    });
  });

  it("brings a table's far places next to its others, in their order", () => {
    const statement = buildPlacesInRange({ table: "t_tasks" });
    expect(statement.text).toContain(
      `where "tableurdb_position" > 4503599627370496 or "tableurdb_position" < -4503599627370496`,
    );
    expect(statement.text).toContain(
      `row_number() over (partition by "tableurdb_position" > 0 order by "tableurdb_position", "tableurdb_seq")`,
    );
    expect(statement.values).toEqual([]);
    expect(() => buildPlacesInRange({ table: 'x"; drop' })).toThrow();
  });

  it("refuses a page past the read limit, a bad number, and a bad id", () => {
    expect(() =>
      buildSnapshotKeys({ table: "t_tasks", after: "0", limit: 1001 }),
    ).toThrow();
    expect(() =>
      buildSnapshotKeys({ table: "t_tasks", after: "-1", limit: 10 }),
    ).toThrow();
    expect(() =>
      buildSnapshotKeys({ table: 'x"; drop', after: "0", limit: 10 }),
    ).toThrow();
    expect(() => buildRowSeqs({ table: "t_tasks", ids: ["r1"] })).toThrow();
    expect(() => buildRowIdsBySeq({ table: "t_tasks", seqs: [] })).toThrow();
    expect(() =>
      buildRowIdsBySeq({ table: "t_tasks", seqs: ["1; drop"] }),
    ).toThrow();
    expect(() => buildRowSeqs({ table: "t_tasks", ids: [] })).toThrow();
  });

  it("links rows through a foreign key and through a junction, pair by pair", () => {
    const keys = buildSnapshotForeignKeys({
      from: "t_tasks",
      to: "t_teams",
      column: "team",
      fromSeqs: ["1", "2"],
      toSeqs: ["9", "9"],
    });
    expect(keys.text).toBe(
      `update "t_tasks" s set "team" = t."id" from unnest($1::bigint[], $2::bigint[]) as p ("from_seq", "to_seq") join "t_teams" t on t."tableurdb_seq" = p."to_seq" where s."tableurdb_seq" = p."from_seq"`,
    );
    expect(keys.values).toEqual([
      ["1", "2"],
      ["9", "9"],
    ]);
    const junction = buildSnapshotJunction({
      from: "t_tasks",
      to: "t_tasks",
      junction: "j_blocks",
      field: "blocks",
      userId: USER,
      tableId: TABLE,
      fromSeqs: ["1"],
      toSeqs: ["2"],
    });
    expect(junction.text).toContain(
      `insert into "j_blocks" ("left_id", "right_id") select s."id", t."id" from unnest($1::bigint[], $2::bigint[]) as p ("from_seq", "to_seq") join "t_tasks" s on s."tableurdb_seq" = p."from_seq" join "t_tasks" t on t."tableurdb_seq" = p."to_seq" on conflict do nothing`,
    );
    expect(junction.text).toContain(`'snapshot' from linked l group by`);
    expect(junction.values).toEqual([["1"], ["2"], USER, TABLE, "blocks"]);
  });

  it("refuses pairs that do not match, too many, or a bad number", () => {
    const base = {
      from: "t_tasks",
      to: "t_teams",
      column: "team",
    };
    expect(() =>
      buildSnapshotForeignKeys({ ...base, fromSeqs: ["1"], toSeqs: [] }),
    ).toThrow();
    expect(() =>
      buildSnapshotForeignKeys({ ...base, fromSeqs: [], toSeqs: [] }),
    ).toThrow();
    const many = Array.from({ length: MAX_SNAPSHOT_LINK_PAIRS + 1 }, () => "1");
    expect(() =>
      buildSnapshotForeignKeys({ ...base, fromSeqs: many, toSeqs: many }),
    ).toThrow();
    expect(() =>
      buildSnapshotForeignKeys({ ...base, fromSeqs: ["x"], toSeqs: ["1"] }),
    ).toThrow();
    expect(() =>
      buildSnapshotJunction({
        from: "t_tasks",
        to: "t_teams",
        junction: "j_x",
        field: "x",
        userId: "nobody",
        tableId: TABLE,
        fromSeqs: ["1"],
        toSeqs: ["2"],
      }),
    ).toThrow();
  });

  it("reads each row's dates, authors, and status when asked", () => {
    const statement = buildSnapshotKeys({
      table: "t_tasks",
      after: "0",
      limit: 10,
      state: true,
    });
    expect(statement.text).toContain(`"tableurdb_status" as "status"`);
    expect(statement.text).toContain(
      `to_char("tableurdb_created_at" at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "createdAt"`,
    );
    expect(statement.text).toContain(
      `to_char("tableurdb_updated_at" at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "updatedAt"`,
    );
    expect(statement.text).toContain(
      `"tableurdb_created_by"::text as "createdBy"`,
    );
    expect(statement.text).toContain(
      `"tableurdb_updated_by"::text as "updatedBy"`,
    );
  });

  it("takes copied rows from their first state to another", () => {
    const move = {
      table: "t_tasks",
      seqs: ["1", "2"],
      from: "draft",
      to: "approved",
    };
    const statement = buildCopiedStatus(move);
    expect(statement.text).toBe(
      `with moved as (update "t_tasks" set "tableurdb_status" = $1 where "tableurdb_seq" = any($2::bigint[]) and "tableurdb_status" = $3 returning 1) select count(*)::int as "count" from moved`,
    );
    expect(statement.values).toEqual(["approved", ["1", "2"], "draft"]);
    for (const wrong of [
      { to: "draft" },
      { seqs: [] },
      { seqs: ["x"] },
      { seqs: Array.from({ length: MAX_SNAPSHOT_LINK_PAIRS + 1 }, () => "1") },
      { table: 'x"; drop' },
    ]) {
      expect(() => buildCopiedStatus({ ...move, ...wrong })).toThrow();
    }
  });
});

describe("what a snapshot's statements refuse, field by field", () => {
  const seqs = ["1", "2"];
  const builders = {
    keys: (change: object) =>
      buildSnapshotKeys({ table: "t_a", after: "0", limit: 10, ...change }),
    status: (change: object) =>
      buildCopiedStatus({
        table: "t_a",
        seqs,
        from: "draft",
        to: "done",
        ...change,
      }),
    ids: (change: object) =>
      buildRowIdsBySeq({ table: "t_a", seqs, ...change }),
    seqs: (change: object) =>
      buildRowSeqs({ table: "t_a", ids: [ROW], ...change }),
    after: (change: object) => buildPositionsAfter({ table: "t_a", ...change }),
    places: (change: object) => buildPlacesInRange({ table: "t_a", ...change }),
    keysOf: (change: object) =>
      buildSnapshotForeignKeys({
        from: "t_a",
        to: "t_b",
        column: "owner",
        fromSeqs: seqs,
        toSeqs: seqs,
        ...change,
      }),
    junction: (change: object) =>
      buildSnapshotJunction({
        from: "t_a",
        to: "t_b",
        junction: "j_ab",
        field: "owner",
        userId: USER,
        tableId: TABLE,
        fromSeqs: seqs,
        toSeqs: seqs,
        ...change,
      }),
  };

  it("takes each statement as written, and refuses a table or a field it cannot name, by what it is", () => {
    expectTablesChecked(builders, {
      keys: ["table"],
      status: ["table"],
      ids: ["table"],
      seqs: ["table"],
      after: ["table"],
      places: ["table"],
      keysOf: ["from", "to"],
      junction: ["from", "to", "junction"],
    });
    expect(outcome(() => builders.keysOf({ column: "A" }))).toBe(
      "invalid_column_name",
    );
    expect(outcome(() => builders.junction({ field: "a b" }))).toBe(
      "invalid_column_name",
    );
  });

  it("refuses a row's number with anything before or after its digits", () => {
    for (const bad of ["1x", "x1", " 1", "-1", "1".repeat(20)]) {
      expect(
        outcome(() => builders.keys({ after: bad })),
        bad,
      ).toBe("invalid_snapshot");
      expect(
        outcome(() => builders.status({ seqs: [bad] })),
        bad,
      ).toBe("invalid_snapshot");
      expect(
        outcome(() => builders.ids({ seqs: ["1", bad] })),
        bad,
      ).toBe("invalid_snapshot");
      expect(
        outcome(() => builders.keysOf({ fromSeqs: ["1"], toSeqs: [bad] })),
        bad,
      ).toBe("invalid_snapshot");
      expect(
        outcome(() => builders.junction({ fromSeqs: [bad], toSeqs: ["1"] })),
        bad,
      ).toBe("invalid_snapshot");
    }
    expect(outcome(() => builders.keys({ after: "1".repeat(19) }))).toBe("ok");
  });

  it("refuses a row's id, an author or a table that is not an id, whole", () => {
    for (const bad of [`x${ROW}`, `${ROW}x`, "row"]) {
      expect(
        outcome(() => builders.seqs({ ids: [ROW, bad] })),
        bad,
      ).toBe("invalid_row_id");
      expect(
        outcome(() => builders.junction({ userId: bad })),
        bad,
      ).toBe("invalid_body");
      expect(
        outcome(() => builders.junction({ tableId: bad })),
        bad,
      ).toBe("invalid_body");
    }
    expect(outcome(() => builders.seqs({ ids: [ROW.toUpperCase()] }))).toBe(
      "ok",
    );
  });

  it("takes as many rows as one statement may, and not one more, nor none", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) => String(index + 1));
    const top = many(MAX_SNAPSHOT_LINK_PAIRS);
    const past = many(MAX_SNAPSHOT_LINK_PAIRS + 1);
    for (const [run, expected] of [
      [() => builders.status({ seqs: top }), "ok"],
      [() => builders.status({ seqs: past }), "invalid_limit"],
      [() => builders.status({ seqs: [] }), "invalid_limit"],
      [() => builders.ids({ seqs: top }), "ok"],
      [() => builders.ids({ seqs: past }), "invalid_limit"],
      [
        () => builders.seqs({ ids: Array(MAX_SNAPSHOT_LINK_PAIRS).fill(ROW) }),
        "ok",
      ],
      [
        () =>
          builders.seqs({ ids: Array(MAX_SNAPSHOT_LINK_PAIRS + 1).fill(ROW) }),
        "invalid_limit",
      ],
      [() => builders.seqs({ ids: [] }), "invalid_limit"],
      [() => builders.keysOf({ fromSeqs: top, toSeqs: top }), "ok"],
      [
        () => builders.keysOf({ fromSeqs: past, toSeqs: past }),
        "invalid_limit",
      ],
      [() => builders.keys({ limit: 1 }), "ok"],
      [() => builders.keys({ limit: 0 }), "invalid_limit"],
      [() => builders.keys({ limit: 1.5 }), "invalid_limit"],
    ] as Array<[() => unknown, string]>) {
      expect(outcome(run)).toBe(expected);
    }
    // A state moved to itself is no step.
    expect(outcome(() => builders.status({ to: "draft" }))).toBe(
      "invalid_status",
    );
  });

  it("asks for the ids of the rows by their numbers, and their numbers by their ids", () => {
    expect(builders.seqs({})).toEqual({
      text: 'select "id", "tableurdb_seq"::text as "seq" from "t_a" where "id" = any($1::uuid[])',
      values: [[ROW]],
    });
  });
});
