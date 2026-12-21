import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EngineAccess,
  EngineCatalog,
  EngineTable,
  FilterGroup,
} from "@anygriddb/core";

const runStatement = vi.hoisted(() =>
  vi.fn<
    (
      db: unknown,
      statement: { text: string; values: unknown[] },
    ) => Promise<Array<{ row_id: string }>>
  >(),
);

vi.mock(import("@anygriddb/db"), async (importOriginal) => ({
  ...(await importOriginal()),
  runStatement: runStatement as never,
}));

import {
  applyControlPlaneReadSpec,
  clientFilter,
  intersectRowIds,
  stripControlPlaneFilter,
  unionRowIds,
} from "./control-plane-read-filter.js";

const NOTE_ID = "field-note";

function externalCatalog(): EngineCatalog {
  const table: EngineTable = {
    id: "t-ext",
    storage: "external",
    physicalName: "x_t",
    external: {
      sourceId: "s",
      dialect: "postgres",
      schema: "public",
      name: "items",
      key: ["id"],
    },
    primaryColumn: "name",
    columns: [
      {
        id: "c-name",
        name: "name",
        label: "Name",
        fieldType: "text",
        config: {},
        physical: { name: "name", type: "text", zone: "UTC" },
      },
      {
        id: NOTE_ID,
        name: "note",
        label: "Note",
        fieldType: "text",
        config: {},
        physical: {
          name: "note",
          type: "text",
          zone: "UTC",
          controlPlane: true,
        },
      },
    ],
  };
  return {
    table,
    tables: new Map([[table.id, table]]),
    readable: () => true,
  };
}

describe("stripControlPlaneFilter", () => {
  it("keeps client leaves and collects control-plane ones", () => {
    const isCp = (name: string) => name === "note";
    const { filter, removed } = stripControlPlaneFilter(
      {
        conjunction: "and",
        conditions: [
          { column: "name", op: "is", value: "Ada" },
          { column: "note", op: "is", value: "vip" },
          {
            conjunction: "and",
            conditions: [{ column: "note", op: "is_not_empty" }],
          },
        ],
      },
      isCp,
    );
    expect(removed).toEqual([
      { column: "note", op: "is", value: "vip" },
      { column: "note", op: "is_not_empty" },
    ]);
    expect(filter).toEqual({
      conjunction: "and",
      conditions: [{ column: "name", op: "is", value: "Ada" }],
    });
  });

  it("returns undefined when every leaf was control-plane", () => {
    const { filter, removed } = stripControlPlaneFilter(
      {
        conjunction: "and",
        conditions: [{ column: "note", op: "is_empty" }],
      },
      (name) => name === "note",
    );
    expect(filter).toBeUndefined();
    expect(removed).toHaveLength(1);
  });
});

describe("clientFilter", () => {
  const filter = (op: string, value?: unknown) =>
    ({
      conjunction: "and",
      conditions: [
        { column: "name", op: "is", value: "Ada" },
        { column: "note", op, value },
      ],
    }) as never;

  it("leaves a kept field's condition to its own read, once checked", () => {
    expect(clientFilter(externalCatalog(), filter("contains", "vip"))).toEqual({
      conjunction: "and",
      conditions: [{ column: "name", op: "is", value: "Ada" }],
    });
  });

  it("refuses a comparison the field has not, or a value it cannot hold", () => {
    expect(() => clientFilter(externalCatalog(), filter("gt", 3))).toThrow(
      expect.objectContaining({ code: "invalid_filter" }),
    );
    expect(() =>
      clientFilter(externalCatalog(), filter("is", true), { check: "values" }),
    ).toThrow(expect.objectContaining({ code: "invalid_filter" }));
  });

  it("only leaves it out where the browser colours the rows", () => {
    expect(
      clientFilter(externalCatalog(), filter("gt", 3), { check: false }),
    ).toEqual({
      conjunction: "and",
      conditions: [{ column: "name", op: "is", value: "Ada" }],
    });
  });
});

describe("intersectRowIds / unionRowIds", () => {
  it("intersects with an existing list or copies when none", () => {
    expect(intersectRowIds(undefined, ["a", "b"])).toEqual(["a", "b"]);
    expect(intersectRowIds(["a", "c"], ["a", "b"])).toEqual(["a"]);
    expect(intersectRowIds(["a"], ["b"])).toEqual([]);
  });

  it("unions without duplicates", () => {
    expect(unionRowIds(["a"], ["a", "b"])).toEqual(["a", "b"]);
  });
});

describe("applyControlPlaneReadSpec", () => {
  const db = {} as never;
  // No rule here shows a field on some rows: nothing asks which.
  const unasked = () => Promise.reject(new Error("no rule shows a field"));
  const apply = (
    engine: EngineCatalog,
    spec: Parameters<typeof applyControlPlaneReadSpec>[2],
    shownAmong: Parameters<typeof applyControlPlaneReadSpec>[3] = unasked,
  ) => applyControlPlaneReadSpec(db, engine, spec, shownAmong);
  const ruled = (access: Partial<EngineAccess>): EngineCatalog => ({
    ...externalCatalog(),
    access: {
      hidden: () => false,
      readOnly: () => false,
      rowFilter: () => undefined,
      ...access,
    },
  });
  const onNote = (op: "contains" | "is_empty", value?: string) => ({
    limit: 50,
    filter: {
      conjunction: "and" as const,
      conditions: [
        { column: "note", op, ...(value === undefined ? {} : { value }) },
      ],
    },
  });
  const EU: FilterGroup = {
    conjunction: "and",
    conditions: [{ column: "name", op: "is", value: "EU" }],
  };

  beforeEach(() => {
    runStatement.mockReset();
  });

  it("leaves a spec without control-plane filters alone", async () => {
    const engine = externalCatalog();
    const spec = {
      limit: 50,
      filter: {
        conjunction: "and" as const,
        conditions: [{ column: "name", op: "is" as const, value: "Ada" }],
      },
    };
    await expect(apply(engine, spec)).resolves.toBe(spec);
    expect(runStatement).not.toHaveBeenCalled();
  });

  it("resolves inclusion filters to rowIds and strips the leaf", async () => {
    runStatement.mockResolvedValueOnce([{ row_id: "r1" }, { row_id: "r2" }]);
    const next = await apply(externalCatalog(), {
      limit: 50,
      filter: {
        conjunction: "and",
        conditions: [
          { column: "name", op: "is", value: "Ada" },
          { column: "note", op: "is", value: "vip" },
        ],
      },
    });
    expect(runStatement.mock.calls[0]?.[1].values).toEqual(
      expect.arrayContaining([NOTE_ID, "t-ext"]),
    );
    expect(next).toEqual({
      limit: 50,
      rowIds: ["r1", "r2"],
      filter: {
        conjunction: "and",
        conditions: [{ column: "name", op: "is", value: "Ada" }],
      },
    });
  });

  it("resolves is_empty via excludeRowIds of non-blank bags", async () => {
    runStatement.mockResolvedValueOnce([{ row_id: "filled" }]);
    const next = await apply(externalCatalog(), {
      limit: 50,
      filter: {
        conjunction: "and",
        conditions: [{ column: "note", op: "is_empty" }],
      },
    });
    expect(runStatement.mock.calls[0]?.[1].values).toEqual(
      expect.arrayContaining([NOTE_ID, "t-ext"]),
    );
    expect(next).toEqual({
      limit: 50,
      excludeRowIds: ["filled"],
    });
  });

  it("resolves is_not via excludeRowIds of the matching value", async () => {
    runStatement.mockResolvedValueOnce([{ row_id: "vip-row" }]);
    const next = await apply(externalCatalog(), {
      limit: 50,
      filter: {
        conjunction: "and",
        conditions: [{ column: "note", op: "is_not", value: "vip" }],
      },
    });
    expect(runStatement.mock.calls[0]?.[1].values).toEqual(
      expect.arrayContaining([NOTE_ID, "t-ext"]),
    );
    expect(next).toEqual({
      limit: 50,
      excludeRowIds: ["vip-row"],
    });
  });

  it("returns null when inclusion matches nothing", async () => {
    runStatement.mockResolvedValueOnce([]);
    await expect(
      apply(externalCatalog(), {
        limit: 50,
        filter: {
          conjunction: "and",
          conditions: [{ column: "note", op: "is", value: "missing" }],
        },
      }),
    ).resolves.toBeNull();
  });

  it("rejects a control-plane leaf under OR", async () => {
    await expect(
      apply(externalCatalog(), {
        limit: 50,
        filter: {
          conjunction: "or",
          conditions: [
            { column: "name", op: "is", value: "Ada" },
            { column: "note", op: "is", value: "vip" },
          ],
        },
      }),
    ).rejects.toThrow(/kept in AnyGridDB/);
  });

  it("reads a kept field hidden from the reader as empty, without reading it", async () => {
    const engine = ruled({ hidden: (_table, name) => name === "note" });
    await expect(apply(engine, onNote("contains", "vip"))).resolves.toBeNull();
    await expect(apply(engine, onNote("is_empty"))).resolves.toEqual({
      limit: 50,
    });
    expect(runStatement).not.toHaveBeenCalled();
  });

  it("chooses by a field shown on some rows only the rows that show it", async () => {
    const engine = ruled({
      shownOn: (_table, name) => (name === "note" ? EU : undefined),
    });
    const shownAmong = vi.fn(() => Promise.resolve(["r1"]));
    runStatement.mockResolvedValueOnce([{ row_id: "r1" }, { row_id: "r2" }]);
    await expect(
      apply(engine, onNote("contains", "vip"), shownAmong),
    ).resolves.toEqual({ limit: 50, rowIds: ["r1"] });
    runStatement.mockResolvedValueOnce([{ row_id: "r1" }, { row_id: "r2" }]);
    await expect(
      apply(engine, onNote("is_empty"), shownAmong),
    ).resolves.toEqual({ limit: 50, excludeRowIds: ["r1"] });
    expect(shownAmong).toHaveBeenCalledWith(EU, ["r1", "r2"]);
  });
});
