import { describe, expect, it } from "vitest";
import { parseColumnConfig } from "./field-config";
import { parseFormula } from "./formula";
import { PRIMARY_TYPES } from "./field-types";
import { deriveColumnName } from "./names";
import { columnDefinitionSchema } from "./schemas";
import { BASE_TEMPLATES, findTemplate, templateOn } from "./templates";
import { viewConfigSchema } from "./view-config";

describe("BASE_TEMPLATES", () => {
  it.each(BASE_TEMPLATES.map((template) => [template.id, template] as const))(
    "%s is consistent",
    (_, template) => {
      const keys = new Set(template.tables.map((table) => table.key));
      for (const table of template.tables) {
        const names = new Set(table.columns.map((column) => column.name));
        for (const column of table.columns) {
          expect(columnDefinitionSchema.safeParse(column).success).toBe(true);
          if (column.formulaSource) {
            const refs = table.columns.map((item) => ({
              name: item.name ?? "",
              label: item.label ?? "",
            }));
            expect(() =>
              parseFormula(column.formulaSource ?? "", refs),
            ).not.toThrow();
            // Its display settings are ones a formula field keeps.
            expect(() =>
              parseColumnConfig("formula", {
                ...column.config,
                expr: parseFormula(column.formulaSource ?? "", refs),
              }),
            ).not.toThrow();
          }
        }
        for (const row of table.rows ?? []) {
          for (const key of Object.keys(row)) expect(names.has(key)).toBe(true);
        }
        for (const view of table.views ?? []) {
          expect(viewConfigSchema.safeParse(view.config ?? {}).success).toBe(
            true,
          );
        }
      }
      for (const link of template.links ?? []) {
        expect(keys.has(link.from) && keys.has(link.to)).toBe(true);
        // Names a column can have, kept as they are.
        for (const name of [link.name, link.inverseName]) {
          expect(deriveColumnName(name, new Set())).toBe(name);
        }
      }
      for (const computed of template.computed ?? []) {
        // Rollups run over the inverse column of a link into their table.
        const inverse = (template.links ?? []).find(
          (link) =>
            link.to === computed.table &&
            link.inverseName === computed.relation,
        );
        expect(inverse).toBeDefined();
        const source = template.tables.find(
          (table) => table.key === inverse?.from,
        );
        expect(
          source?.columns.some((column) => column.name === computed.target),
        ).toBe(true);
      }
    },
  );

  it("writes money computed from money as money", () => {
    const money = (template: string, table: string, column: string) =>
      findTemplate(template)
        ?.tables.find((item) => item.key === table)
        ?.columns.find((item) => item.name === column)?.config;
    expect(money("crm", "deals", "weighted_amount")).toMatchObject({
      number: { style: "currency", currency: "EUR" },
    });
    expect(money("inventory", "products", "stock_value")).toMatchObject({
      number: { style: "currency", currency: "EUR" },
    });
    // A yes/no formula keeps no number format.
    expect(money("inventory", "products", "to_reorder")).toBeUndefined();
  });

  it("finds templates by id and nothing else", () => {
    expect(findTemplate("crm")?.name).toBe("CRM");
    expect(findTemplate("unknown")).toBeUndefined();
  });
});

describe("a template's sample dates", () => {
  const named = (id: string) => {
    const template = findTemplate(id);
    if (!template) throw new Error(`no template ${id}`);
    return template;
  };
  const rowsOf = (id: string, table: string, on: Date) =>
    templateOn(named(id), on).tables.find((item) => item.key === table)?.rows ??
    [];

  it("are counted from the day the base is made, none written as a date", () => {
    for (const template of BASE_TEMPLATES) {
      for (const table of template.tables) {
        const dated = table.columns
          .filter(
            (column) =>
              column.fieldType === "date" || column.fieldType === "datetime",
          )
          .map((column) => column.name ?? "");
        for (const row of table.rows ?? []) {
          for (const name of dated) {
            const value = row[name];
            // A date of its own would be stale a few months on.
            expect(
              value === undefined ||
                value === null ||
                typeof value === "object",
              `${template.id}.${table.key}.${name}`,
            ).toBe(true);
          }
        }
      }
    }
  });

  it("become dates and instants of that day's calendar", () => {
    // The end of a February in a leap year, and of a year.
    const deals = rowsOf("crm", "deals", new Date("2028-02-27T22:00:00Z"));
    expect(deals.map((row) => row.expected_close)).toEqual([
      "2028-03-02",
      "2028-04-02",
      "2028-02-07",
    ]);
    const sessions = rowsOf(
      "events",
      "sessions",
      new Date("2026-12-30T10:00:00Z"),
    );
    expect(sessions.map((row) => [row.start, row.end])).toEqual([
      ["2026-12-31T08:30:00.000Z", "2026-12-31T09:30:00.000Z"],
      ["2026-12-31T13:00:00.000Z", "2026-12-31T16:00:00.000Z"],
      ["2027-01-01T15:00:00.000Z", "2027-01-01T16:00:00.000Z"],
    ]);
    // What is not a day stays as written.
    expect(deals[0]).toMatchObject({
      title: "Production line",
      amount: 48000,
    });
  });

  it("put what a calendar shows first on the page it opens", () => {
    // A calendar opens on today's month and shows six weeks: whatever
    // the day, the five days after it are on that page.
    const shown = (id: string, table: string, field: string) =>
      (findTemplate(id)?.tables.find((item) => item.key === table)?.rows ?? [])
        .map((row) => row[field])
        .filter(
          (value): value is { day: number } =>
            typeof value === "object" && value !== null && "day" in value,
        )
        .some((value) => value.day >= 0 && value.day <= 5);
    expect(shown("events", "sessions", "start")).toBe(true);
    expect(shown("crm", "deals", "expected_close")).toBe(true);
  });

  it("keep an empty value, a list and a text as written", () => {
    const made = templateOn(
      {
        id: "t",
        name: "T",
        description: "",
        tables: [
          {
            key: "items",
            name: "Items",
            columns: [],
            rows: [{ empty: null, tags: ["a"], name: "x", due: { day: 1 } }],
          },
        ],
      },
      new Date("2026-06-15T12:00:00Z"),
    );
    expect(made.tables[0]?.rows).toEqual([
      { empty: null, tags: ["a"], name: "x", due: "2026-06-16" },
    ]);
  });

  it("leave a project under way and a task late, as a team finds them", () => {
    const [redesign] = rowsOf("projects", "projects", new Date("2026-06-15"));
    expect(redesign).toMatchObject({ start: "2026-05-28", end: "2026-07-13" });
  });
});

describe("what a template's views, forms and links name", () => {
  it.each(BASE_TEMPLATES.map((template) => [template.id, template] as const))(
    "%s names only fields, options and rows its base holds",
    (_, template) => {
      const links = template.links ?? [];
      for (const table of template.tables) {
        const where = `${template.id}.${table.key}`;
        const columns = new Map(
          table.columns.map((column) => [column.name ?? "", column]),
        );
        // A link adds a field on each side of it.
        const fields = new Set([
          ...columns.keys(),
          ...links
            .filter((link) => link.from === table.key)
            .map((link) => link.name),
          ...links
            .filter((link) => link.to === table.key)
            .map((link) => link.inverseName),
        ]);
        expect(table.rows?.length ?? 0, where).toBeGreaterThan(0);
        // Each sample row has a name: the first field that can labels it.
        const primary = table.columns.find((column) =>
          PRIMARY_TYPES.has(column.fieldType),
        );
        expect(primary, where).toBeDefined();
        for (const row of table.rows ?? []) {
          expect(row[primary?.name ?? ""], where).toBeTruthy();
        }
        for (const view of table.views ?? []) {
          const config = view.config ?? {};
          for (const [key, value] of Object.entries(config)) {
            if (key.endsWith("Column")) {
              expect(
                fields.has(String(value)),
                `${where} ${view.name} ${key}`,
              ).toBe(true);
            }
          }
          const form = config.form as
            { fields: Array<{ column: string }> } | undefined;
          for (const field of form?.fields ?? []) {
            expect(fields.has(field.column), `${where} ${view.name}`).toBe(
              true,
            );
          }
          const typeOf = (key: string) =>
            columns.get(String(config[key]))?.fieldType;
          if (view.viewType === "kanban") {
            expect(typeOf("stackColumn"), `${where} ${view.name}`).toBe(
              "single_select",
            );
          }
          if (view.viewType === "calendar" || view.viewType === "timeline") {
            for (const key of ["startColumn", "endColumn"]) {
              if (config[key] === undefined) continue;
              expect(
                ["date", "datetime"],
                `${where} ${view.name} ${key}`,
              ).toContain(typeOf(key));
            }
          }
        }
        // A sample row's choice is one of its field's options, each in its colour.
        for (const column of table.columns) {
          if (column.fieldType !== "single_select") continue;
          for (const option of (
            column.config as { options?: Array<{ color?: string }> }
          ).options ?? []) {
            expect(option.color, `${where}.${column.name}`).toMatch(/^[a-z]+$/);
          }
          const options = new Set(
            (
              (column.config as { options?: Array<{ name: string }> })
                .options ?? []
            ).map((option) => option.name),
          );
          for (const row of table.rows ?? []) {
            const value = row[column.name ?? ""];
            if (value === undefined || value === null) continue;
            expect(
              typeof value === "string" && options.has(value),
              `${where}.${column.name}`,
            ).toBe(true);
          }
        }
      }
      for (const link of links) {
        const rowsOf = (key: string) =>
          template.tables.find((table) => table.key === key)?.rows?.length ?? 0;
        const where = `${template.id} ${link.from}.${link.name}`;
        expect(link.rows?.length ?? 0, where).toBeGreaterThan(0);
        for (const [from, to] of link.rows ?? []) {
          expect(from, where).toBeLessThan(rowsOf(link.from));
          expect(to, where).toBeLessThan(rowsOf(link.to));
        }
        // A link to one row keeps one: a second pair would be dropped.
        if (!link.multiple) {
          const froms = (link.rows ?? []).map(([from]) => from);
          expect(new Set(froms).size, where).toBe(froms.length);
        }
      }
    },
  );
});
