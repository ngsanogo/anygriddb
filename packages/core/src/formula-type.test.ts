import { describe, expect, it } from "vitest";
import { checkFormulaTyped, typeFormula } from "./formula-type";
import type { FormulaTypeColumn, FormulaTypeContext } from "./formula-type";

const columns: FormulaTypeColumn[] = [
  { id: "1", name: "title", label: "Title", fieldType: "text", config: {} },
  { id: "2", name: "price", label: "Price", fieldType: "number", config: {} },
  { id: "3", name: "qty", label: "Qty", fieldType: "number", config: {} },
  { id: "4", name: "due", label: "Due", fieldType: "date", config: {} },
];

const refs = columns.map(({ name, label }) => ({ name, label }));

const ctx = {
  tableId: "00000000-0000-4000-8000-000000000099",
  columns,
};

describe("typeFormula", () => {
  it("accepts a typed arithmetic formula and reports its kind", () => {
    const typed = typeFormula("{Price} * {Qty}", refs, ctx);
    expect(typed).toMatchObject({ kind: "number", limits: [] });
  });

  it("rejects a type error the parser alone would accept", () => {
    const problem = checkFormulaTyped("DATE_ADD({Due}, 1, {Title})", refs, ctx);
    expect(problem?.code).toMatch(/invalid_(arguments|formula|unit)/);
  });

  it("refuses to read a field kept in AnyGridDB for a client's table", () => {
    const note: FormulaTypeColumn = {
      id: "5",
      name: "note",
      label: "Note",
      fieldType: "text",
      config: {},
      controlPlane: true,
    };
    const problem = checkFormulaTyped(
      "{Title} & {Note}",
      [...refs, { name: "note", label: "Note" }],
      { ...ctx, columns: [...columns, note], engine: "mysql" },
    );
    expect(problem?.code).toBe("control_plane_formula");
    expect(
      checkFormulaTyped("{Title}", refs, {
        ...ctx,
        columns: [...columns, note],
      }),
    ).toBeNull();
  });

  it("rejects an unknown field with a span from the parser", () => {
    const problem = checkFormulaTyped("{Missing}", refs, ctx);
    expect(problem?.code).toBe("unknown_field");
    expect(problem?.from).toBeGreaterThanOrEqual(0);
  });

  it("marks approximate functions on MySQL", () => {
    const typed = typeFormula("SQRT({Price})", refs, {
      ...ctx,
      engine: "mysql",
    });
    expect(typed).toMatchObject({ kind: "number" });
    if ("limits" in typed) {
      expect(typed.limits.some((limit) => limit.fn === "SQRT")).toBe(true);
    }
  });
});

describe("a formula typed as the server will on save", () => {
  it("notes each engine's approximate functions, none on PostgreSQL", () => {
    for (const engine of ["mysql", "mariadb", "sqlserver", "oracle"] as const) {
      expect(typeFormula("SQRT({Price})", refs, { ...ctx, engine })).toEqual({
        kind: "number",
        limits: [{ code: "approximate", engine, fn: "SQRT" }],
      });
    }
    expect(
      typeFormula("SQRT({Price})", refs, { ...ctx, engine: "postgres" }),
    ).toStrictEqual({ kind: "number", limits: [] });
  });

  it("leaves out the field being edited, and spans the whole formula with what it refuses", () => {
    expect(
      typeFormula("{Price} * 2", refs, { ...ctx, excludeColumn: "price" }),
    ).toEqual({ code: "unknown_column", detail: "price", from: 0, to: 11 });
  });

  it("refuses an empty formula, and spans what the parser refuses", () => {
    expect(typeFormula("", refs, ctx)).toEqual({
      code: "invalid_formula",
      from: 0,
      to: 0,
    });
    expect(typeFormula("   ", refs, ctx)).toEqual({
      code: "invalid_formula",
      from: 0,
      to: 3,
    });
    expect(typeFormula("{Title} & {Missing}", refs, ctx)).toMatchObject({
      code: "unknown_field",
      from: 10,
      to: 19,
    });
  });

  it("types a row's id on a client's engine", () => {
    expect(
      typeFormula("RECORD_ID()", refs, { ...ctx, engine: "mysql" }),
    ).toEqual({ kind: "text", limits: [] });
  });

  it("gives a list's element kind, and none for a single value", () => {
    const tags: FormulaTypeColumn = {
      id: "6",
      name: "tags",
      label: "Tags",
      fieldType: "multi_select",
      config: {},
    };
    expect(
      typeFormula("{Tags}", [...refs, tags], {
        ...ctx,
        columns: [...columns, tags],
      }),
    ).toStrictEqual({ kind: "array", elem: "text", limits: [] });
    expect(typeFormula("{Title}", refs, ctx)).toStrictEqual({
      kind: "text",
      limits: [],
    });
  });

  it("types a lookup by the linked table it is given", () => {
    const clientsId = "00000000-0000-4000-8000-000000000011";
    const linked: FormulaTypeColumn[] = [
      ...columns,
      {
        id: "7",
        name: "client",
        label: "Client",
        fieldType: "relation_one_to_many",
        config: {},
        relation: {
          kind: "one_to_many",
          direction: "forward",
          targetTableId: clientsId,
          fkColumn: "client",
        },
      },
      {
        id: "8",
        name: "client_age",
        label: "Client age",
        fieldType: "lookup",
        config: { relation: "client", target: "age" },
      },
    ];
    const clients = {
      id: clientsId,
      columns: [
        {
          id: "c1",
          name: "age",
          label: "Age",
          fieldType: "number" as const,
          config: {},
        },
      ],
    };
    const lookup = (tables: FormulaTypeContext["tables"]) =>
      typeFormula("{Client age}", [...refs, ...linked], {
        ...ctx,
        columns: linked,
        ...(tables ? { tables } : {}),
      });
    expect(lookup([clients, { id: ctx.tableId, columns: [] }])).toMatchObject({
      kind: "array",
      elem: "number",
    });
    // Without it, what the lookup reads is not known.
    expect(lookup(undefined)).toMatchObject({ kind: "array", elem: "text" });
  });
});
