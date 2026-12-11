import { describe, expect, it } from "vitest";
import {
  airtableToSnapshot,
  type AirtableRecord,
  type AirtableTable,
} from "./airtable";
import { OPTION_COLORS } from "./field-config";
import { baseSnapshotSchema, MAX_SNAPSHOT_TABLES } from "./snapshot";

type Field = AirtableTable["fields"][number];

function convert(
  tables: AirtableTable[],
  records: Record<string, AirtableRecord[]> = {},
  name = "Base",
) {
  const { snapshot, report } = airtableToSnapshot({
    name,
    tables,
    records: new Map(Object.entries(records)),
  });
  expect(() => baseSnapshotSchema.parse(snapshot)).not.toThrow();
  return {
    snapshot,
    notes: report.map(
      (item) => `${item.field ?? item.view ?? "-"}:${item.note}`,
    ),
  };
}

const table = (
  id: string,
  fields: Field[],
  more: Partial<AirtableTable> = {},
): AirtableTable => ({
  id,
  name: id,
  primaryFieldId: fields[0]?.id ?? "",
  fields,
  views: [],
  ...more,
});

/** One table of these fields, and one record of these values. */
function one(
  fields: Field[],
  values: Record<string, unknown> = {},
  more: Partial<AirtableTable> = {},
) {
  const { snapshot, notes } = convert([table("tblA", fields, more)], {
    tblA: [{ id: "rec1", fields: values }],
  });
  const [only] = snapshot.tables;
  return {
    table: only,
    columns: only?.columns ?? [],
    row: only?.rows?.[0] ?? {},
    notes,
  };
}

/** The column one field makes, and its cell of one value. */
function field(
  type: string,
  value?: unknown,
  options?: Record<string, unknown>,
) {
  const { columns, row, notes } = one(
    [{ id: "fldA", name: "Cell", type, ...(options ? { options } : {}) }],
    value === undefined ? {} : { fldA: value },
  );
  const [column] = columns;
  return { column, cell: column ? row[column.name ?? ""] : undefined, notes };
}

const when = "2026-03-01T10:00:00.000Z";

describe("each field Airtable gives", () => {
  it.each([
    ["singleLineText", "Ada", "text", "Ada"],
    ["multilineText", "a\nb", "long_text", "a\nb"],
    ["richText", "**b**", "long_text", "**b**"],
    ["email", "ada@example.org", "email", "ada@example.org"],
    ["url", "https://example.org/", "url", "https://example.org/"],
    ["phoneNumber", "555-0100", "phone", "555-0100"],
    ["barcode", { text: "0123" }, "text", "0123"],
    ["number", 12.5, "number", 12.5],
    ["number", "12", "number", undefined],
    ["number", Number.POSITIVE_INFINITY, "number", undefined],
    ["percent", 0.125, "number", 12.5],
    ["percent", 0.07, "number", 7],
    ["percent", "x", "number", undefined],
    ["percent", Number.NaN, "number", undefined],
    ["checkbox", true, "boolean", true],
    ["checkbox", "true", "boolean", false],
    ["singleSelect", "  Gold  ", "single_select", "Gold"],
    ["singleSelect", "g".repeat(101), "single_select", "g".repeat(100)],
    ["singleSelect", 3, "single_select", undefined],
    ["multipleSelects", ["x", 2, "y"], "multi_select", ["x", "y"]],
    ["multipleSelects", "x", "multi_select", undefined],
    ["date", when, "date", "2026-03-01"],
    ["date", "03/01/2026", "date", undefined],
    ["date", "on 2026-03-01", "date", undefined],
    ["date", "2026-03-1", "date", undefined],
    ["date", 20260301, "date", undefined],
    ["dateTime", when, "datetime", when],
    ["dateTime", "not a time", "datetime", undefined],
    ["dateTime", 5, "datetime", undefined],
    ["rating", 4, "rating", 4],
    ["duration", 90, "duration", 90],
  ] as const)("%s of %j is a %s of %j", (type, value, fieldType, cell) => {
    const made = field(type, value);
    expect(made.column?.fieldType).toBe(fieldType);
    expect(made.cell).toEqual(cell);
    expect(made.notes).toEqual([]);
  });

  it.each([
    ["createdTime", when, "datetime", when, "system_as_values"],
    ["lastModifiedTime", when, "datetime", when, "system_as_values"],
    ["autoNumber", 7, "number", 7, "system_as_values"],
    [
      "singleCollaborator",
      { id: "usr1", name: "Ana", email: "ana@example.org" },
      "text",
      "Ana <ana@example.org>",
      "people_as_text",
    ],
    [
      "multipleCollaborators",
      [{ email: "a@example.org" }, { name: "B" }],
      "text",
      "a@example.org, B",
      "people_as_text",
    ],
    ["createdBy", { id: "usr1" }, "text", '{"id":"usr1"}', "people_as_text"],
    ["lastModifiedBy", { label: "Ana" }, "text", "Ana", "people_as_text"],
    [
      "multipleAttachments",
      [{ filename: "a.png" }, { filename: "b.pdf" }],
      "long_text",
      "a.png\nb.pdf",
      "attachments_as_names",
    ],
    [
      "multipleAttachments",
      "a.png",
      "long_text",
      undefined,
      "attachments_as_names",
    ],
    [
      "somethingNew",
      [1, true, null, "x"],
      "long_text",
      "1, true, , x",
      "unknown_as_text",
    ],
    ["somethingNew", false, "long_text", "false", "unknown_as_text"],
    ["somethingNew", 3, "long_text", "3", "unknown_as_text"],
    ["somethingNew", null, "long_text", undefined, "unknown_as_text"],
  ] as const)(
    "%s of %j is a %s of %j, with a note",
    (type, value, fieldType, cell, note) => {
      const made = field(type, value);
      expect(made.column?.fieldType).toBe(fieldType);
      expect(made.cell).toEqual(cell);
      expect(made.notes).toEqual([`Cell:${note}`]);
    },
  );

  it("leaves a value Airtable did not give out of the row", () => {
    expect(
      one([{ id: "fldA", name: "A", type: "singleLineText" }]).row,
    ).toStrictEqual({ __id: "rec1" });
    const made = one([
      { id: "fldA", name: "A", type: "singleLineText" },
      { id: "fldF", name: "F", type: "formula" },
    ]);
    expect(made.columns[1]?.fieldType).toBe("long_text");
    expect(made.notes).toEqual(["F:formula_as_values"]);
  });

  it("leaves a button out, and gives a table left with no field one to name its rows", () => {
    const { table: made, notes } = one([
      { id: "fldA", name: "Run", type: "button" },
    ]);
    expect(made?.columns).toEqual([
      { name: "name", label: "Name", fieldType: "text" },
    ]);
    expect(made?.primary).toBe("name");
    expect(notes).toEqual(["Run:button_skipped"]);
  });

  it("keeps a number's decimals from 0 to 8, and a rating's top from 1 to 10", () => {
    const number = (precision: unknown) =>
      field("number", 1, { precision }).column?.config;
    expect(number(0)).toEqual({ number: { precision: 0 } });
    expect(number(8)).toEqual({ number: { precision: 8 } });
    for (const refused of [-1, 9, "2"]) {
      expect(number(refused), String(refused)).toStrictEqual({ number: {} });
    }
    const rating = (max: unknown) => field("rating", 1, { max }).column?.config;
    expect(rating(7)).toEqual({ ratingMax: 7 });
    expect(rating(0)).toEqual({ ratingMax: 1 });
    expect(rating(12)).toEqual({ ratingMax: 10 });
    expect(rating("7")).toEqual({ ratingMax: 5 });
    expect(field("percent", 1).column?.config).toEqual({
      number: { style: "percent" },
    });
  });

  it("reads a currency by its symbol, and keeps the number without one it knows", () => {
    const currency = (options: Record<string, unknown>) =>
      field("currency", 1, options).column?.config;
    for (const [symbol, code] of [
      [" $ ", "USD"],
      ["€", "EUR"],
      ["£", "GBP"],
      ["¥", "JPY"],
      ["CHF", "CHF"],
    ]) {
      expect(currency({ symbol, precision: 2 }), symbol).toEqual({
        number: { precision: 2, style: "currency", currency: code },
      });
    }
    expect(currency({ symbol: "₿" })).toStrictEqual({ number: {} });
    expect(currency({ symbol: 36 })).toStrictEqual({ number: {} });
    expect(field("currency", 1).column?.config).toStrictEqual({ number: {} });
  });

  it("takes a description of 1,000 characters at most, a table's too", () => {
    const { table: made } = one(
      [
        {
          id: "fldA",
          name: "Cell",
          type: "singleLineText",
          description: "d".repeat(1_001),
        },
        { id: "fldB", name: "Bare", type: "singleLineText" },
      ],
      {},
      { description: "t".repeat(1_001) },
    );
    expect(made?.description).toBe("t".repeat(1_000));
    expect(made?.columns[0]?.description).toBe("d".repeat(1_000));
    expect(made?.columns[1]).not.toHaveProperty("description");
    expect(
      one([{ id: "fldA", name: "A", type: "email" }]).table,
    ).not.toHaveProperty("description");
  });
});

describe("a select's choices", () => {
  const options = (choices: unknown) =>
    field("singleSelect", undefined, { choices }).column?.config;

  it("take Airtable's colour by its first word", () => {
    const colors = [
      ["blueLight2", "blue"],
      ["cyanBright", "teal"],
      ["tealDark1", "teal"],
      ["greenLight1", "green"],
      ["yellow", "yellow"],
      ["orangeLight2", "orange"],
      ["redBright", "red"],
      ["pinkDark1", "pink"],
      ["purpleLight1", "purple"],
      ["grayBright", "gray"],
    ];
    expect(
      options(colors.map(([color], n) => ({ name: `c${String(n)}`, color }))),
    ).toEqual({
      options: colors.map(([, color], n) => ({ name: `c${String(n)}`, color })),
    });
  });

  it("take the palette in turn where the colour is not one it knows", () => {
    const choices = Array.from({ length: 12 }, (_, n) => ({
      name: `c${String(n)}`,
      ...(n === 3 ? { color: "magenta" } : n === 4 ? { color: 4 } : {}),
    }));
    expect(options(choices)).toEqual({
      options: choices.map(({ name }, n) => ({
        name,
        color: OPTION_COLORS[n % OPTION_COLORS.length],
      })),
    });
  });

  it("are named, trimmed, cut, and kept once, where a list holds them", () => {
    expect(
      options([
        { name: " Gold " },
        { name: "Gold", color: "red" },
        "loose",
        null,
        { color: "red" },
        { name: "   " },
        { name: 5 },
        { name: "x".repeat(101) },
      ]),
    ).toEqual({
      options: [
        { name: "Gold", color: OPTION_COLORS[0] },
        { name: "5", color: OPTION_COLORS[6] },
        { name: "x".repeat(100), color: OPTION_COLORS[7] },
      ],
    });
    expect(options("Gold")).toEqual({ options: [] });
    expect(field("multipleSelects").column?.config).toEqual({ options: [] });
  });
});

describe("the names it gives", () => {
  it("label a field without braces or control characters, 100 characters at most, once", () => {
    const { columns } = one(
      [
        "Total\t{x}\n  due",
        "{}",
        "Amount",
        "amount",
        "AMOUNT",
        "y".repeat(101),
        "y".repeat(100),
      ].map((name, n) => ({
        id: `fld${String(n)}`,
        name,
        type: "singleLineText",
      })),
    );
    expect(columns.map((column) => column.label)).toEqual([
      "Total x due",
      "Field",
      "Amount",
      "amount 2",
      "AMOUNT 3",
      "y".repeat(100),
      `${"y".repeat(98)} 2`,
    ]);
    expect(new Set(columns.map((column) => column.name)).size).toBe(7);
  });

  it("name tables and views once each, and fall back where a name holds nothing", () => {
    const { snapshot, notes } = convert(
      [
        table("tblA", [{ id: "fldA", name: "A", type: "singleLineText" }], {
          name: "Orders",
          views: [
            { id: "viw1", name: "Grid view", type: "grid" },
            { id: "viw2", name: "grid view", type: "form" },
            { id: "viw3", name: "\u202E", type: "kanban" },
            { id: "viw4", name: "Gallery", type: "gallery" },
            { id: "viw5", name: "Plan", type: "gantt" },
            { id: "viw6", name: "Days", type: "calendar" },
            { id: "viw7", name: "Line", type: "timeline" },
            { id: "viw8", name: "Board", type: "block" },
          ],
        }),
        table("tblB", [{ id: "fldB", name: "B", type: "singleLineText" }], {
          name: "orders",
        }),
        table("tblC", [{ id: "fldC", name: "C", type: "singleLineText" }], {
          name: "\u0007",
        }),
        table("tblD", [{ id: "fldD", name: "D", type: "singleLineText" }], {
          name: "z".repeat(81),
        }),
        table("tblE", [{ id: "fldE", name: "E", type: "singleLineText" }], {
          name: "z".repeat(80),
        }),
      ],
      {},
      "",
    );
    expect(snapshot.base.name).toBe("Airtable");
    expect(snapshot.tables.map((made) => made.name)).toEqual([
      "Orders",
      "orders 2",
      "Table 3",
      "z".repeat(80),
      `${"z".repeat(78)} 2`,
    ]);
    expect(snapshot.tables[0]?.views).toEqual([
      { name: "Grid view", viewType: "grid" },
      { name: "grid view 2", viewType: "form" },
      { name: "View", viewType: "kanban" },
      { name: "Gallery", viewType: "gallery" },
      { name: "Plan", viewType: "timeline" },
      { name: "Days", viewType: "calendar" },
      { name: "Line", viewType: "timeline" },
    ]);
    expect(notes).toEqual(["Board:view_skipped", "-:view_settings"]);
  });

  it("keeps a table's primary field where it is one, else its first", () => {
    const fields: Field[] = [
      { id: "fldRun", name: "Run", type: "button" },
      { id: "fldA", name: "A", type: "singleLineText" },
      { id: "fldB", name: "B", type: "singleLineText" },
    ];
    expect(one(fields, {}, { primaryFieldId: "fldB" }).table?.primary).toBe(
      "b",
    );
    expect(one(fields, {}, { primaryFieldId: "fldRun" }).table?.primary).toBe(
      "a",
    );
  });
});

describe("how much it takes", () => {
  it("takes the first tables, fields and views the snapshot holds", () => {
    const many = Array.from({ length: MAX_SNAPSHOT_TABLES + 1 }, (_, n) =>
      table(`tbl${String(n)}`, [
        { id: `fld${String(n)}`, name: "A", type: "singleLineText" },
      ]),
    );
    expect(convert(many).snapshot.tables).toHaveLength(MAX_SNAPSHOT_TABLES);
    const { table: wide } = one(
      Array.from({ length: 201 }, (_, n) => ({
        id: `fld${String(n)}`,
        name: `F${String(n)}`,
        type: "singleLineText",
      })),
      {},
      {
        views: Array.from({ length: 51 }, (_, n) => ({
          id: `viw${String(n)}`,
          name: `V${String(n)}`,
          type: "grid",
        })),
      },
    );
    expect(wide?.columns).toHaveLength(200);
    expect(wide?.columns.at(-1)?.label).toBe("F199");
    expect(wide?.views).toHaveLength(50);
  });
});

describe("links between tables", () => {
  const people = (fields: Field[] = []) =>
    table("tblP", [
      { id: "fldName", name: "Name", type: "singleLineText" },
      ...fields,
    ]);
  const tasks = (link: Record<string, unknown>, fields: Field[] = []) =>
    table("tblT", [
      { id: "fldTitle", name: "Title", type: "singleLineText" },
      {
        id: "fldOwner",
        name: "Owner",
        type: "multipleRecordLinks",
        options: link,
      },
      ...fields,
    ]);

  it("stay one-way where the other end has no field of its own", () => {
    const ids = Array.from({ length: 501 }, (_, n) => `rec${String(n)}`);
    const { snapshot } = convert(
      [
        people(),
        tasks({ linkedTableId: "tblP", inverseLinkFieldId: "fldGone" }),
      ],
      {
        tblT: [
          { id: "recT1", fields: { fldOwner: ids } },
          { id: "recT2", fields: { fldOwner: [] } },
          { id: "recT3", fields: { fldOwner: "rec1" } },
        ],
      },
    );
    expect(snapshot.links).toEqual([
      {
        from: "t2",
        to: "t1",
        name: "owner",
        label: "Owner",
        inverseLabel: "tblT",
        twoWay: false,
        multiple: true,
        links: [{ from: "recT1", to: ids.slice(0, 500) }],
      },
    ]);
  });

  it("take one record where Airtable prefers one, and carry no rows when none links", () => {
    const { snapshot } = convert([
      people(),
      tasks({ linkedTableId: "tblP", prefersSingleRecordLink: true }),
    ]);
    expect(snapshot.links[0]).toMatchObject({ multiple: false });
    expect(snapshot.links[0]).not.toHaveProperty("links");
    expect(snapshot.links[0]).not.toHaveProperty("inverseName");
    const { snapshot: prefers } = convert([
      people(),
      tasks({ linkedTableId: "tblP", prefersSingleRecordLink: "true" }),
    ]);
    expect(prefers.links[0]).toMatchObject({ multiple: true });
  });

  it("keep a table's link to itself one-way, each field its own", () => {
    const { snapshot } = convert([
      table("tblP", [
        { id: "fldName", name: "Name", type: "singleLineText" },
        {
          id: "fldBoss",
          name: "Boss",
          type: "multipleRecordLinks",
          options: { linkedTableId: "tblP", inverseLinkFieldId: "fldTeam" },
        },
        {
          id: "fldTeam",
          name: "Team",
          type: "multipleRecordLinks",
          options: { linkedTableId: "tblP", inverseLinkFieldId: "fldBoss" },
        },
      ]),
    ]);
    expect(
      snapshot.links.map((link) => [link.name, link.twoWay, link.to]),
    ).toEqual([
      ["boss", false, "t1"],
      ["team", false, "t1"],
    ]);
  });

  it("read a link to a table it did not take, or to none, as text", () => {
    expect(field("multipleRecordLinks", ["recX"]).notes).toEqual([
      "Cell:unknown_as_text",
    ]);
    const made = field("multipleRecordLinks", ["recX", "recY"], {
      linkedTableId: "tblElsewhere",
    });
    expect(made.column?.fieldType).toBe("long_text");
    expect(made.cell).toBe("recX, recY");
    expect(made.notes).toEqual(["Cell:unknown_as_text"]);
  });

  it("keep a lookup through the table's own link of a plain field, else its values", () => {
    const lookup = (options: Record<string, unknown>, result?: string) =>
      ({
        id: "fldLook",
        name: "Look",
        type: "multipleLookupValues",
        options: {
          ...options,
          ...(result ? { result: { type: result } } : {}),
        },
      }) as Field;
    const through = (look: Field, extra: Field[] = []) =>
      convert(
        [
          people([
            {
              id: "fldAge",
              name: "Age",
              type: "formula",
              options: { formula: "1" },
            },
            { id: "fldText", name: "Text", type: "singleLineText" },
            ...extra,
          ]),
          tasks({ linkedTableId: "tblP" }, [look]),
        ],
        { tblT: [{ id: "recT1", fields: { fldLook: [3] } }] },
      );
    const kept = through(
      lookup({
        recordLinkFieldId: "fldOwner",
        fieldIdInLinkedTable: "fldName",
      }),
    );
    expect(kept.snapshot.computed).toEqual([
      {
        table: "t2",
        name: "look",
        label: "Look",
        relation: "owner",
        target: "name",
      },
    ]);
    expect(kept.notes).toEqual([]);
    for (const options of [
      { recordLinkFieldId: "fldOwner", fieldIdInLinkedTable: "fldAge" },
      { recordLinkFieldId: "fldOwner", fieldIdInLinkedTable: "fldGone" },
      { recordLinkFieldId: "fldGone", fieldIdInLinkedTable: "fldName" },
      { recordLinkFieldId: "fldTitle", fieldIdInLinkedTable: "fldName" },
      { recordLinkFieldId: "fldElse", fieldIdInLinkedTable: "fldName" },
      { recordLinkFieldId: "fldOwner", fieldIdInLinkedTable: "fldElse" },
      { recordLinkFieldId: "fldOwner", fieldIdInLinkedTable: "fldCount" },
      { recordLinkFieldId: "fldOwner", fieldIdInLinkedTable: "fldLookup" },
      { recordLinkFieldId: "fldOwner", fieldIdInLinkedTable: "fldRun" },
    ]) {
      // People's own link is named as the tasks' one: only the table's
      // own link is read through.
      const values = through(lookup(options), [
        {
          id: "fldElse",
          name: "Owner",
          type: "multipleRecordLinks",
          options: { linkedTableId: "tblT" },
        },
        {
          id: "fldCount",
          name: "Count",
          type: "count",
          options: { recordLinkFieldId: "fldElse" },
        },
        { id: "fldLookup", name: "Lookup", type: "multipleLookupValues" },
        { id: "fldRun", name: "Run", type: "button" },
      ]);
      expect(
        values.snapshot.computed.filter((item) => item.table === "t2"),
        JSON.stringify(options),
      ).toEqual([]);
      expect(values.notes).toContain("Look:lookup_as_values");
      const [, madeTasks] = values.snapshot.tables;
      expect(madeTasks?.rows?.[0]).toMatchObject({ look: "3" });
      expect(
        madeTasks?.columns.find((column) => column.name === "look")?.label,
      ).toBe("Look");
    }
  });

  it("count through the table's own link, by the linked table's primary field", () => {
    const count = (recordLinkFieldId: string, primaryFieldId = "fldName") =>
      convert(
        [
          { ...people(), primaryFieldId },
          tasks({ linkedTableId: "tblP" }, [
            {
              id: "fldCount",
              name: "Count",
              type: "count",
              options: { recordLinkFieldId },
            },
          ]),
        ],
        { tblT: [{ id: "recT1", fields: { fldCount: 2 } }] },
      );
    expect(count("fldOwner").snapshot.computed).toEqual([
      {
        table: "t2",
        name: "count",
        label: "Count",
        relation: "owner",
        target: "name",
        fn: "count",
      },
    ]);
    expect(count("fldOwner", "fldGone").snapshot.computed[0]).toMatchObject({
      target: "owner",
    });
    for (const relation of ["fldGone", "fldTitle"]) {
      const values = count(relation);
      expect(values.snapshot.computed).toEqual([]);
      expect(values.notes).toEqual(["Count:rollup_as_values"]);
      expect(values.snapshot.tables[1]?.rows?.[0]).toMatchObject({
        count: "2",
      });
    }
  });
});

describe("a computed field read as its values", () => {
  it.each([
    ["number", 2.5, "number", 2.5],
    ["currency", 3, "number", 3],
    ["percent", 0.5, "number", 50],
    ["rating", 4, "number", 4],
    ["duration", 60, "number", 60],
    ["autoNumber", 9, "number", 9],
    ["count", 2, "number", 2],
    ["number", "2", "number", undefined],
    ["checkbox", true, "boolean", true],
    ["checkbox", 1, "boolean", undefined],
    ["date", when, "date", "2026-03-01"],
    ["dateTime", when, "datetime", when],
    ["singleLineText", ["a", "b"], "long_text", "a, b"],
  ] as const)(
    "a result of %s, %j, is a %s of %j",
    (type, value, fieldType, cell) => {
      const made = field("rollup", value, { result: { type } });
      expect(made.column?.fieldType).toBe(fieldType);
      expect(made.cell).toEqual(cell);
      expect(made.notes).toEqual(["Cell:rollup_as_values"]);
    },
  );

  it("is long text when Airtable says nothing of its result", () => {
    expect(field("rollup", { name: "x" }).column?.fieldType).toBe("long_text");
  });
});

describe("a formula", () => {
  const formula = (source: unknown, extra: Field[] = []) => {
    const { columns, notes } = one([
      { id: "fldP", name: "Price", type: "number" },
      { id: "fldP2", name: "price", type: "number" },
      ...extra,
      {
        id: "fldF",
        name: "Formula",
        type: "formula",
        options: { formula: source, result: { type: "number" } },
      },
    ]);
    return {
      column: columns.find((column) => column.label === "Formula"),
      notes,
    };
  };

  it("comes after the fields it reads, in its order among formulas", () => {
    const { columns } = one([
      {
        id: "fldF1",
        name: "First",
        type: "formula",
        options: { formula: "1" },
      },
      { id: "fldA", name: "A", type: "number" },
      {
        id: "fldF2",
        name: "Second",
        type: "formula",
        options: { formula: "2" },
      },
      { id: "fldB", name: "B", type: "number" },
    ]);
    expect(columns.map((column) => column.label)).toEqual([
      "A",
      "B",
      "First",
      "Second",
    ]);
  });

  it("reads its fields by id or by name, written with their labels", () => {
    expect(formula("{fldP2} * 2 + {price}").column).toMatchObject({
      fieldType: "formula",
      formulaSource: "{price 2} * 2 + {price 2}",
    });
  });

  it("comes as values when it reads what is not a plain field of its table, or does not parse", () => {
    for (const source of [
      "",
      "   ",
      42,
      "{fldGone} * 2",
      "{Gone} * 2",
      "{fldLook} * 2",
      "{fldElse}",
      "{fldP} +",
    ]) {
      const made = formula(source, [
        {
          id: "fldLook",
          name: "Look",
          type: "rollup",
          options: { result: { type: "number" } },
        },
      ]);
      expect(made.column?.fieldType, String(source)).toBe("number");
      expect(made.notes).toContain("Formula:formula_as_values");
    }
    const elsewhere = convert([
      table("tblA", [
        { id: "fldA", name: "A", type: "number" },
        {
          id: "fldF",
          name: "F",
          type: "formula",
          options: { formula: "{fldB} * 2" },
        },
      ]),
      table("tblB", [{ id: "fldB", name: "B", type: "number" }]),
    ]);
    expect(elsewhere.notes).toEqual(["F:formula_as_values"]);
  });
});
