import { describe, expect, it } from "vitest";
import type { FieldType } from "../field-types";
import { MARIADB, MYSQL, POSTGRES, type SqlDialect } from "./dialect";
import { ORACLE } from "./dialect-oracle";
import { SQLSERVER } from "./dialect-sqlserver";
import type { EngineColumn, EngineTable, PhysicalColumn } from "./engine";
import { SqlParams } from "./params";
import { describeColumns } from "./read";
import {
  columnSql,
  idSql,
  keyColumns,
  keySql,
  readTableSql,
  stableOrderSql,
  storeOf,
  systemSql,
} from "./storage";

const column = (
  name: string,
  physical?: Partial<PhysicalColumn>,
  fieldType: FieldType = "text",
): EngineColumn => ({
  id: name,
  name,
  label: name,
  fieldType,
  config: {},
  ...(physical
    ? { physical: { name, type: "text", zone: "UTC", ...physical } }
    : {}),
});

/** A source's secret, as migration 0193 makes one. */
const SECRET = "ab".repeat(16);

const native: EngineTable = {
  id: "tbl1",
  storage: "native",
  physicalName: "t_abc",
  columns: [column("title")],
};

const client = (
  external: Partial<NonNullable<EngineTable["external"]>> = {},
  columns: EngineColumn[] = [column("code", { type: "varchar(10)" })],
): EngineTable => ({
  id: "tbl2",
  storage: "external",
  physicalName: "x_orders",
  external: {
    sourceId: "src1",
    dialect: "postgres",
    schema: "public",
    name: "orders",
    key: ["code"],
    ...external,
  },
  columns,
});

describe("where a table's rows are read", () => {
  it("reads a client's table live in its own database, a copy in TableurDB's", () => {
    expect(storeOf(native)).toBe("tableurdb");
    expect(storeOf(client())).toBe("source:src1");
    expect(storeOf(client({ sourceId: "src2" }))).toBe("source:src2");
    expect(storeOf(client({ synced: true }))).toBe("tableurdb");
  });

  it("joins the fields TableurDB added to a client's table on its key", () => {
    const side = { schema: "ag", name: "orders_side" };
    const columns = [
      column("a", {}),
      column("b", {}),
      column("total", {}, "number"),
      column("gone", { missing: true }),
      column("kept", { controlPlane: true }),
      column("note", { side: true }),
      column("label"),
    ];
    expect(readTableSql(client({ key: ["a", "b"], side }, columns))).toBe(
      `(select t."a", t."b", t."total", s."note" from "public"."orders" t left join "ag"."orders_side" s on s."a" = t."a" and s."b" = t."b")`,
    );
    // Read by SQL that names one of them: that one, and the key.
    expect(
      readTableSql(client({ key: ["a", "b"], side }, columns), {
        alias: "o",
        sql: `coalesce(o."total", 0), p."label", o."note"`,
      }),
    ).toBe(
      `(select t."a", t."b", t."total", s."note" from "public"."orders" t left join "ag"."orders_side" s on s."a" = t."a" and s."b" = t."b")`,
    );
    expect(
      readTableSql(client({ key: ["a", "b"], side }, columns), {
        alias: "o",
        sql: `o."note", p."total"`,
      }),
    ).toBe(
      `(select t."a", t."b", s."note" from "public"."orders" t left join "ag"."orders_side" s on s."a" = t."a" and s."b" = t."b")`,
    );
    // Without a key, without a side field, or without a side table: the
    // client's table alone.
    expect(readTableSql(client({ key: [], side }, columns))).toBe(
      `"public"."orders"`,
    );
    expect(readTableSql(client({ key: ["a"], side }, [column("a", {})]))).toBe(
      `"public"."orders"`,
    );
    expect(readTableSql(client({ key: ["a"] }, columns))).toBe(
      `"public"."orders"`,
    );
  });
});

describe("a column as a read takes it", () => {
  // A dialect that says which kind of null it was asked for.
  const spy: SqlDialect = { ...MYSQL, nullOf: (kind) => `null:${kind}` };

  it("reads a field kept elsewhere as a null of its value's kind", () => {
    for (const [fieldType, kind] of [
      ["number", "number"],
      ["boolean", "boolean"],
      ["date", "date"],
      ["datetime", "datetime"],
      ["text", "text"],
      ["formula", "text"],
      ["multi_select", "text"],
      ["user", "text"],
      ["attachment", "text"],
    ] as const) {
      for (const physical of [{ missing: true }, { controlPlane: true }]) {
        expect(
          columnSql("r", column("f", physical, fieldType), spy),
          fieldType,
        ).toBe(`null:${kind}`);
      }
    }
    // On PostgreSQL, TableurDB's own engine, a null of the field's type.
    expect(columnSql("r", column("f", { missing: true }, "number"))).toBe(
      "null::numeric",
    );
    expect(
      columnSql("r", column("f", { controlPlane: true }, "multi_select")),
    ).toBe("null::text[]");
  });

  it("reads TableurDB's own column by its name, a document as its text", () => {
    expect(columnSql("r", column("title"))).toBe(`r."title"`);
    expect(columnSql("r", column("data", undefined, "json"))).toBe(
      `r."data"::text`,
    );
  });
});

describe("how a row is named and ordered", () => {
  it("joins links on TableurDB's id, or a client table's one key", () => {
    expect(keySql(native, "r")).toBe(`r."id"`);
    expect(keySql(client(), "r")).toBe(`r."code"`);
    for (const key of [[], ["a", "b"]]) {
      expect(() => keySql(client({ key }), "r"), key.join()).toThrow(
        "Invalid relation",
      );
    }
  });

  it("names each key column, with its type, under an alias or none", () => {
    expect(keyColumns(client(), "r")).toEqual([
      { sql: `r."code"`, type: "varchar(10)" },
    ]);
    expect(keyColumns(client(), "")).toEqual([
      { sql: `"code"`, type: "varchar(10)" },
    ]);
    expect(keyColumns(client({ key: ["other"] }), "r")).toEqual([
      { sql: `r."other"`, type: undefined },
    ]);
    expect(keyColumns(native, "r")).toEqual([]);
  });

  it("gives a row's id by TableurDB's uuid, a copy's kept id, the key, or the content", () => {
    expect(idSql(native, "r")).toBe(`r."id"`);
    expect(idSql(client({ synced: true }), "r")).toBe(`r."tableurdb_id"`);
    expect(idSql(client(), "r")).toBe(
      POSTGRES.keyId([{ sql: `r."code"`, type: "varchar(10)" }]),
    );
    const view = client({ dialect: "mysql", key: [], contentSecret: SECRET }, [
      column("a", {}),
      column("b"),
      column("c", {}),
    ]);
    const params = new SqlParams();
    expect(idSql(view, "r", params)).toBe(
      MYSQL.contentId("r", [`r."a"`, `r."c"`], MYSQL.textParam("$1")),
    );
    expect(params.values).toEqual([SECRET]);
    expect(idSql(view, "r", params)).toContain("$1");
    expect(params.values).toEqual([SECRET]);
  });

  it("keys the id of a row without a key with its source's secret, or reads none", () => {
    const columns = [column("a", {}), column("b", {})];
    const keyed = (contentSecret?: string) => {
      const params = new SqlParams();
      const sql = idSql(
        client(
          {
            key: [],
            ...(contentSecret === undefined ? {} : { contentSecret }),
          },
          columns,
        ),
        "r",
        params,
      );
      return { sql, params };
    };
    const held = keyed(SECRET);
    expect(held.sql).toBe(`md5($1::text || md5(row_to_json(r)::text))`);
    expect(held.sql).not.toContain(SECRET);
    expect(held.params.values).toEqual([SECRET]);
    expect(keyed(SECRET.replace("a", "c")).params.values).not.toEqual(
      held.params.values,
    );
    // Each engine keys the digest with the parameter, never the secret.
    for (const dialect of [POSTGRES, MYSQL, MARIADB, SQLSERVER, ORACLE]) {
      const sql = dialect.contentId("r", [`r."a"`], dialect.textParam("$1"));
      expect(sql).toContain("$1");
      expect(sql).not.toContain(SECRET);
    }
    expect(SQLSERVER.contentId("r", [`r."a"`], "$1")).toContain(
      "convert(varchar(32), $1)",
    );
    expect(ORACLE.contentId("r", [`r."a"`], "$1")).toContain(
      "cast($1 as varchar2(32))",
    );
    expect(() =>
      idSql(client({ key: [], contentSecret: SECRET }, columns), "r"),
    ).toThrow(expect.objectContaining({ code: "internal_error" }));
    for (const secret of [
      undefined,
      "",
      SECRET.toUpperCase(),
      `${SECRET}0`,
      `${SECRET.slice(1)}'`,
    ]) {
      expect(() => keyed(secret)).toThrow(
        expect.objectContaining({ code: "internal_error" }),
      );
    }
  });

  it("names the rows of a view left without a field, on every engine", () => {
    for (const dialect of [
      "postgres",
      "mysql",
      "mariadb",
      "sqlserver",
      "oracle",
    ] as const) {
      const table = client({ dialect, key: [], contentSecret: SECRET }, []);
      const params = new SqlParams();
      expect(idSql(table, "r", params)).toContain("$1");
      expect(params.values).toEqual([SECRET]);
      // The catalog describes every table at once: one that could not be
      // described would close it whole.
      expect(
        describeColumns({
          table,
          tables: new Map([[table.id, table]]),
          readable: () => true,
        }),
      ).toEqual([]);
    }
    // SQL Server refuses a SELECT of nothing.
    expect(SQLSERVER.contentId("r", [], "$1")).toContain(
      "(select 1 as [none] for json path",
    );
  });

  it("orders rows by TableurDB's sequence, the key, or the row's id", () => {
    expect(stableOrderSql(native, "r")).toEqual([`r."tableurdb_seq"`]);
    expect(stableOrderSql(client({ key: ["a", "b"] }), "r")).toEqual([
      `r."a"`,
      `r."b"`,
    ]);
    const view = client({ key: [], contentSecret: SECRET }, [column("a", {})]);
    const params = new SqlParams();
    expect(stableOrderSql(view, "r", params)).toEqual([
      idSql(view, "r", params),
    ]);
    expect(params.values).toEqual([SECRET]);
  });

  it("reads no system column on a client's table, typed on PostgreSQL", () => {
    expect(systemSql(native, "r", "tableurdb_created_by")).toBe(
      `r."tableurdb_created_by"`,
    );
    for (const [field, sql] of [
      ["tableurdb_status", "null::text"],
      ["tableurdb_seq", "null::bigint"],
      ["tableurdb_created_at", "null::timestamptz"],
      ["tableurdb_updated_at", "null::timestamptz"],
      ["tableurdb_created_by", "null::uuid"],
      ["tableurdb_updated_by", "null::uuid"],
    ] as const) {
      expect(systemSql(client(), "r", field)).toBe(sql);
      expect(systemSql(client({ dialect: "mysql" }), "r", field)).toBe("null");
    }
  });
});
