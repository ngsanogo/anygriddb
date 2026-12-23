/**
 * A row's own computed fields read from layers, each computed once a row,
 * against a real database: formulas over rollups of the row's own lines,
 * an error passed on and caught, a page sorted and filtered by the last
 * of the chain, and a count that reads the same fields as before.
 */
import { randomBytes } from "node:crypto";
import {
  buildAddForeignKeyColumn,
  buildAggregates,
  buildCountRows,
  buildGroupCounts,
  buildCreateTable,
  buildInsert,
  buildReadRows,
  parseFormula,
  type EngineCatalog,
  type EngineColumn,
  type EngineTable,
  type ReadSpec,
} from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test-database.js";
import { runRows, withAudit } from "./audit-context.js";

const suffix = randomBytes(6).toString("hex");
const linesId = "cccccccc-0000-4000-8000-000000000001";
const accountsId = "cccccccc-0000-4000-8000-000000000002";

const lines: EngineTable = {
  id: linesId,
  storage: "native",
  physicalName: `t_lines_${suffix}`,
  primaryColumn: "kind",
  columns: [
    { id: "l1", name: "kind", label: "Kind", fieldType: "text", config: {} },
    {
      id: "l2",
      name: "amount",
      label: "Amount",
      fieldType: "number",
      config: {},
    },
  ],
};

const sumOf = (name: string, kind: string): EngineColumn => ({
  id: name,
  name,
  label: name,
  fieldType: "rollup",
  config: {
    relation: "lines",
    target: "amount",
    fn: "sum",
    filter: {
      conjunction: "and",
      conditions: [{ column: "kind", op: "is", value: kind }],
    },
  },
});

const formulas: Array<[string, string]> = [
  ["net", "{ra} - {rb}"],
  ["checked", 'IF({net} < 0, ERROR("negative"), {net})'],
  ["share", "ROUND({checked} / IF({rn} = 0, 1, {rn}), 2)"],
  ["safe", "IF(IS_ERROR({share}), -1, {share})"],
  ["label", '{safe} & "/" & {net}'],
  ["twice", "{label} & {label}"],
];

const refs = [
  { name: "name", label: "name" },
  ...["ra", "rb", "rn", ...formulas.map(([name]) => name)].map((name) => ({
    name,
    label: name,
  })),
];

const accounts: EngineTable = {
  id: accountsId,
  storage: "native",
  physicalName: `t_accounts_${suffix}`,
  primaryColumn: "name",
  columns: [
    { id: "a1", name: "name", label: "name", fieldType: "text", config: {} },
    {
      id: "a2",
      name: "lines",
      label: "lines",
      fieldType: "relation_one_to_many",
      config: {},
      relation: {
        kind: "one_to_many",
        direction: "inverse",
        targetTableId: linesId,
        fkColumn: "account",
      },
    },
    sumOf("ra", "a"),
    sumOf("rb", "b"),
    {
      id: "rn",
      name: "rn",
      label: "rn",
      fieldType: "rollup",
      config: { relation: "lines", target: "amount", fn: "count" },
    },
    ...formulas.map(([name, source]) => ({
      id: `f_${name}`,
      name,
      label: name,
      fieldType: "formula" as const,
      config: { expr: parseFormula(source, refs) },
    })),
  ],
};

describe("a row's own computed fields, computed once a row", () => {
  const catalog: EngineCatalog = {
    table: accounts,
    tables: new Map([[linesId, lines]]),
    readable: () => true,
  };
  let database: Database;
  let pool: pg.Pool;
  let close: (() => Promise<void>) | undefined;
  const query = async (text: string, values: readonly unknown[] = []) =>
    (await pool.query(text, [...values])).rows;
  const read = async (spec: ReadSpec) => {
    const statement = buildReadRows(catalog, spec);
    expect(statement.columns.filter((column) => column.error)).toEqual([]);
    expect(statement.text).toContain("cross join lateral (select ");
    return query(statement.text, statement.values);
  };
  const shown = ["name", "net", "checked", "share", "safe", "label", "twice"];

  beforeAll(async () => {
    const created = await createTestDatabase("own_values");
    database = created.db;
    pool = created.pool;
    close = created.close;
    for (const statement of [
      ...buildCreateTable({
        table: lines.physicalName,
        columns: lines.columns,
      }),
      ...buildCreateTable({
        table: accounts.physicalName,
        columns: accounts.columns.filter(
          (column) => column.fieldType === "text",
        ),
      }),
      buildAddForeignKeyColumn({
        table: lines.physicalName,
        column: "account",
        targetTable: accounts.physicalName,
      }),
    ]) {
      await query(statement.text, [...statement.values]);
    }
    const userId = (
      await database
        .insertInto("users")
        .values({
          email: `own-${suffix}@example.com`,
          displayName: "Own",
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    const ids = new Map<string, string>();
    await withAudit(database, { userId, tableId: accountsId }, async (tx) => {
      for (const name of ["s1", "s2", "s3"]) {
        const [row] = await runRows(
          tx,
          buildInsert({
            table: accounts.physicalName,
            columns: accounts.columns.slice(0, 1),
            values: { name },
          }),
        );
        ids.set(name, String(row?.id));
      }
    });
    const lineOf: Array<[string, string, number]> = [
      ["s1", "a", 10],
      ["s1", "a", -4],
      ["s1", "b", 3],
      ["s2", "a", 1],
      ["s2", "b", 5],
    ];
    await withAudit(database, { userId, tableId: linesId }, async (tx) => {
      for (const [account, kind, amount] of lineOf) {
        await runRows(tx, {
          text: `insert into "${lines.physicalName}" ("kind", "amount", "account") values ($1, $2, $3) returning "id"`,
          values: [kind, amount, ids.get(account)],
        });
      }
    });
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("reads the chain on each row, its error passed on and caught", async () => {
    const rows = await read({
      limit: 10,
      fields: shown,
      sort: [{ column: "name", direction: "asc" }],
    });
    expect(rows).toMatchObject([
      {
        name: "s1",
        net: "3",
        checked: "3",
        share: "1",
        safe: "1",
        label: "1/3",
        twice: "1/31/3",
        tableurdb_errors: {},
      },
      {
        name: "s2",
        net: "-4",
        checked: null,
        share: null,
        safe: "-1",
        label: "-1/-4",
        twice: "-1/-4-1/-4",
        tableurdb_errors: { checked: "negative", share: "negative" },
      },
      { name: "s3", net: "0", checked: "0", share: "0", safe: "0" },
    ]);
  });

  it("finds a page sorted and filtered by the chain as each row reads it", async () => {
    const sorted = await read({
      limit: 2,
      fields: ["name"],
      sort: [{ column: "safe", direction: "desc" }],
    });
    expect(sorted.map((row) => row.name)).toEqual(["s1", "s3"]);
    const filtered = await read({
      limit: 10,
      fields: ["name", "safe"],
      filter: {
        conjunction: "and",
        conditions: [{ column: "safe", op: "lt", value: 0 }],
      },
    });
    expect(filtered).toMatchObject([{ name: "s2", safe: "-1" }]);
  });

  it("counts, groups and totals the rows by the chain as each row reads it", async () => {
    const count = buildCountRows(catalog, {
      filter: {
        conjunction: "and",
        conditions: [{ column: "label", op: "is", value: "-1/-4" }],
      },
    });
    expect(count.text).toContain("cross join lateral (select ");
    expect((await query(count.text, count.values))[0]?.total).toBe(1);
    const totals = buildAggregates(catalog, {}, [
      { column: "safe", fn: "sum" },
      { column: "net", fn: "min" },
      { column: "share", fn: "count_filled" },
    ]);
    expect(totals.text).toContain("cross join lateral (select ");
    expect((await query(totals.text, totals.values))[0]).toEqual({
      a0: "0",
      a1: "-4",
      a2: 2,
    });
    const groups = buildGroupCounts(catalog, {
      groupBy: [{ column: "safe", direction: "desc" }],
    });
    expect(groups?.text).toContain("cross join lateral (select ");
    const counted = await query(groups?.text ?? "", groups?.values ?? []);
    expect(counted.map((group) => [group.k0, group.count])).toEqual(
      expect.arrayContaining([
        ["1", 1],
        ["0", 1],
        ["-1", 1],
      ]),
    );
  });
});
