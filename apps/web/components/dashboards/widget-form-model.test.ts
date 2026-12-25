import { DEFAULT_HISTOGRAM_BINS, MAX_CHART_CATEGORIES } from "@tableurdb/core";
import { describe, expect, it } from "vitest";
import type { CatalogColumn } from "../../lib/types";
import {
  choiceOf,
  isWidgetKind,
  shownChoices,
  suggestedTitle,
  widgetConfig,
  widgetSavable,
  type WidgetChoice,
} from "./widget-form-model";

const of = (
  name: string,
  kind: string,
  fieldType: string,
  patch: Record<string, unknown> = {},
) =>
  ({
    name,
    label: name.toUpperCase(),
    kind,
    fieldType,
    config: {},
    ...patch,
  }) as unknown as CatalogColumn;

const COLUMNS = [
  of("name", "text", "text"),
  of("amount", "number", "number"),
  of("took", "number", "duration"),
  of("stage", "select", "single_select"),
  of("due", "date", "date"),
];
const VIEWS = [{ id: "grid" }, { id: "kanban" }];

/** A new widget on the table, then what was chosen. */
function chose(change: Partial<WidgetChoice>): WidgetChoice {
  return { ...choiceOf(null, "t1"), title: "Figure", ...change };
}

function saved(change: Partial<WidgetChoice>, columns = COLUMNS) {
  const choice = chose(change);
  return widgetConfig(choice, shownChoices(choice, columns, VIEWS), columns);
}

describe("the form opened on a widget", () => {
  it("starts a new one on the first table, counting rows", () => {
    expect(choiceOf(null, "t1")).toMatchObject({
      kind: "metric",
      title: "",
      tableId: "t1",
      fn: "count_all",
      chartType: "bar",
      bins: String(DEFAULT_HISTOGRAM_BINS),
      period: "day",
      columnsPeriod: "day",
    });
  });

  it("finds a pivot table's lines and columns as a chart's groups and series", () => {
    const choice = choiceOf(
      {
        title: "By stage",
        kind: "pivot",
        config: {
          tableId: "t2",
          rowsBy: "due",
          rowsPeriod: "month",
          columnsBy: "stage",
          fn: "sum",
          column: "amount",
          chartType: "radar",
          limit: 5,
        },
      },
      "t1",
    );
    expect(choice).toMatchObject({
      kind: "pivot",
      tableId: "t2",
      groupBy: "due",
      seriesBy: "stage",
      period: "month",
      column: "amount",
      binned: "amount",
      // A style the form does not draw falls back to columns.
      chartType: "bar",
      shown: "5",
    });
  });

  it("reads back every setting a chart was saved with, its own before a pivot table's", () => {
    expect(
      choiceOf(
        {
          title: "Sales",
          kind: "chart",
          config: {
            tableId: "t2",
            viewId: "kanban",
            chartType: "pie",
            column: "amount",
            bins: 7,
            groupBy: "stage",
            rowsBy: "due",
            seriesBy: "due",
            columnsBy: "stage",
            fn: "sum",
            orderBy: "due",
            order: "value",
            limit: 8,
            sideBySide: true,
            period: "week",
            rowsPeriod: "month",
            columnsPeriod: "year",
          },
        },
        "t1",
      ),
    ).toEqual({
      kind: "chart",
      title: "Sales",
      tableId: "t2",
      viewId: "kanban",
      column: "amount",
      binned: "amount",
      bins: "7",
      groupBy: "stage",
      seriesBy: "due",
      chartType: "pie",
      fn: "sum",
      orderBy: "due",
      byValue: true,
      shown: "8",
      sideBySide: true,
      period: "week",
      columnsPeriod: "year",
    });
  });

  it("takes no setting of the wrong type", () => {
    expect(
      choiceOf(
        {
          title: "Odd",
          kind: "chart",
          config: {
            viewId: 5,
            chartType: 3,
            fn: 7,
            bins: "12",
            order: "name",
            limit: "8",
            sideBySide: "yes",
          },
        },
        "t1",
      ),
    ).toMatchObject({
      tableId: "t1",
      viewId: "",
      chartType: "bar",
      fn: "count_all",
      bins: String(DEFAULT_HISTOGRAM_BINS),
      byValue: false,
      shown: "",
      sideBySide: false,
    });
  });

  it("knows the kinds of widget it draws", () => {
    for (const kind of ["metric", "chart", "pivot", "view_embed"]) {
      expect(isWidgetKind(kind)).toBe(true);
    }
    expect(isWidgetKind("radar")).toBe(false);
    expect(isWidgetKind("")).toBe(false);
  });
});

describe("what the form's lists show", () => {
  it("groups a new chart by a list, a person, a checkbox or a text before any other field", () => {
    const choice = chose({ kind: "chart" });
    const columns = [
      of("amount", "number", "number"),
      of("due", "date", "date"),
      of("stage", "select", "single_select"),
    ];
    expect(shownChoices(choice, columns, VIEWS).grouped).toBe("stage");
    // A list the table's engine cannot compare is no group.
    const unsorted = [
      of("amount", "number", "number"),
      of("stage", "select", "single_select", { noGroup: true }),
    ];
    expect(shownChoices(choice, unsorted, VIEWS).grouped).toBe("amount");
  });

  it("groups by a few values first, then by any field, the title last", () => {
    const choice = chose({ kind: "chart" });
    const title = of("name", "text", "text", { isPrimary: true });
    const city = of("city", "text", "text");
    const due = of("due", "date", "date");
    const grouped = (columns: CatalogColumn[]) =>
      shownChoices(choice, columns, VIEWS).grouped;
    expect(grouped([title, city, of("done", "boolean", "boolean")])).toBe(
      "done",
    );
    expect(grouped([title, due, city])).toBe("due");
    expect(grouped([title])).toBe("name");
  });

  it("offers the week or the month for whatever gives dates, a formula too", () => {
    const columns = [
      of("name", "text", "text"),
      of("due", "date", "date"),
      of("billed", "date", "formula"),
      of("seen", "datetime", "lookup"),
      of("score", "number", "formula"),
    ];
    const shown = (change: Partial<WidgetChoice>) => {
      const choice = chose({ kind: "chart", ...change });
      return shownChoices(choice, columns, VIEWS);
    };
    expect(shown({ groupBy: "due" }).dated).toBe(true);
    expect(shown({ groupBy: "billed" }).dated).toBe(true);
    expect(shown({ groupBy: "name", seriesBy: "seen" }).seriesDated).toBe(true);
    // A formula that gives a number has no week.
    expect(shown({ groupBy: "score" }).dated).toBe(false);
    expect(
      widgetConfig(
        chose({ kind: "chart", groupBy: "billed", period: "month" }),
        shown({ groupBy: "billed" }),
        columns,
      ),
    ).toMatchObject({ groupBy: "billed", period: "month" });
  });

  it("offers a title that says what the widget shows", () => {
    const titled = (change: Partial<WidgetChoice>) => {
      const choice = chose(change);
      return suggestedTitle(choice, shownChoices(choice, COLUMNS, VIEWS), {
        table: "Orders",
        columns: COLUMNS,
        views: VIEWS.map((view) => ({ ...view, name: `View ${view.id}` })),
        measure: "Sum",
        by: (table, field) => `${table} by ${field}`,
      });
    };
    expect(titled({ kind: "metric" })).toBe("Orders");
    expect(titled({ kind: "metric", fn: "sum", column: "amount" })).toBe(
      "Sum · AMOUNT",
    );
    expect(titled({ kind: "chart" })).toBe("Orders by STAGE");
    expect(titled({ kind: "pivot", groupBy: "due" })).toBe("Orders by DUE");
    expect(
      titled({ kind: "chart", chartType: "histogram", binned: "amount" }),
    ).toBe("Orders · AMOUNT");
    expect(titled({ kind: "view_embed", viewId: "kanban" })).toBe(
      "Orders · View kanban",
    );
  });

  it("offers no order for a histogram, nor for a pie", () => {
    const ordered = (chartType: WidgetChoice["chartType"]) => {
      const choice = chose({ kind: "chart", chartType });
      return shownChoices(choice, COLUMNS, VIEWS).ordered;
    };
    expect(ordered("bar")).toBe(true);
    expect(ordered("line")).toBe(true);
    expect(ordered("pie")).toBe(false);
    expect(ordered("histogram")).toBe(false);
  });
});

describe("the settings a widget is saved with", () => {
  it("names a field for a figure that counts rows, and keeps its view", () => {
    expect(saved({ viewId: "kanban" })).toEqual({
      tableId: "t1",
      column: "name",
      fn: "count_all",
      viewId: "kanban",
    });
  });

  it("takes a figure's last value by a date first, then a number", () => {
    expect(saved({ fn: "last", column: "amount" })).toEqual({
      tableId: "t1",
      column: "amount",
      fn: "last",
      orderBy: "due",
    });
  });

  it("saves a chart as its lists show it", () => {
    expect(
      saved({
        kind: "chart",
        fn: "sum",
        column: "name",
        groupBy: "due",
        period: "month",
        seriesBy: "stage",
        byValue: true,
        shown: "500",
        sideBySide: true,
      }),
    ).toEqual({
      tableId: "t1",
      groupBy: "due",
      chartType: "bar",
      fn: "sum",
      // A sum reads a number: the list shows the first, not the text chosen.
      column: "amount",
      seriesBy: "stage",
      period: "month",
      order: "value",
      limit: MAX_CHART_CATEGORIES,
      sideBySide: true,
    });
  });

  it("leaves out what a chart's style or measure does not take", () => {
    expect(
      saved({
        kind: "chart",
        chartType: "pie",
        groupBy: "stage",
        seriesBy: "stage",
        period: "month",
        byValue: true,
        shown: "3",
        sideBySide: true,
      }),
    ).toEqual({
      tableId: "t1",
      groupBy: "stage",
      chartType: "pie",
      fn: "count_all",
    });
    // A last value is a figure's alone: a chart turned from one counts.
    expect(saved({ kind: "chart", fn: "last", groupBy: "stage" })).toEqual({
      tableId: "t1",
      groupBy: "stage",
      chartType: "bar",
      fn: "count_all",
    });
  });

  it("bins a number for a histogram, never a duration", () => {
    expect(
      saved({
        kind: "chart",
        chartType: "histogram",
        binned: "took",
        bins: "7",
      }),
    ).toEqual({
      tableId: "t1",
      chartType: "histogram",
      column: "amount",
      bins: 7,
    });
  });

  it("saves a pivot table's lines, its columns, and their periods", () => {
    expect(
      saved({
        kind: "pivot",
        fn: "avg",
        column: "amount",
        groupBy: "stage",
        seriesBy: "due",
        period: "week",
        columnsPeriod: "year",
      }),
    ).toEqual({
      tableId: "t1",
      rowsBy: "stage",
      columnsBy: "due",
      columnsPeriod: "year",
      fn: "avg",
      column: "amount",
    });
  });

  it("names a period for dates alone, and a day by no period at all", () => {
    expect(
      saved({ kind: "chart", groupBy: "due", period: "day" }),
    ).not.toHaveProperty("period");
    expect(
      saved({ kind: "chart", groupBy: "stage", period: "month" }),
    ).not.toHaveProperty("period");
    expect(
      saved({ kind: "pivot", groupBy: "due", period: "month" }),
    ).toMatchObject({ rowsBy: "due", rowsPeriod: "month" });
    expect(
      saved({ kind: "pivot", groupBy: "due", period: "day" }),
    ).not.toHaveProperty("rowsPeriod");
    // Columns of a list, or of days, take no period.
    for (const change of [
      { seriesBy: "stage", columnsPeriod: "year" },
      { seriesBy: "due", columnsPeriod: "day" },
    ]) {
      expect(
        saved({ kind: "pivot", groupBy: "name", ...change }),
      ).not.toHaveProperty("columnsPeriod");
    }
    expect(
      saved({
        kind: "pivot",
        groupBy: "name",
        seriesBy: "",
        columnsPeriod: "year",
      }),
    ).toEqual({ tableId: "t1", rowsBy: "name", fn: "count_all" });
  });

  it("stands a chart's series side by side only when it has series", () => {
    expect(
      saved({ kind: "chart", groupBy: "stage", sideBySide: true }),
    ).not.toHaveProperty("sideBySide");
  });

  it("embeds the view the list shows: the first while none is chosen", () => {
    expect(saved({ kind: "view_embed" })).toEqual({
      tableId: "t1",
      viewId: "grid",
    });
  });
});

describe("whether the widget can be saved", () => {
  const savable = (change: Partial<WidgetChoice>, columns = COLUMNS) => {
    const choice = chose(change);
    return widgetSavable(choice, shownChoices(choice, columns, VIEWS));
  };

  it("saves what its lists can show", () => {
    expect(savable({})).toBe(true);
    expect(savable({ kind: "chart", groupBy: "stage" })).toBe(true);
    expect(savable({ kind: "view_embed" }, [])).toBe(true);
    expect(savable({ fn: "sum", column: "amount" })).toBe(true);
    expect(savable({ fn: "last", column: "amount" })).toBe(true);
    expect(savable({ kind: "chart", chartType: "histogram" })).toBe(true);
    // A figure that counts rows needs no field it can sort, bin or group.
    const words = [of("name", "text", "text")];
    expect(savable({}, words)).toBe(true);
    const unsorted = [of("name", "text", "text", { noCompare: true })];
    expect(savable({}, unsorted)).toBe(true);
  });

  it("refuses a widget that its table cannot draw, not one without a title", () => {
    expect(savable({ title: "  " })).toBe(true);
    const words = [of("name", "text", "text")];
    // Nothing to add up, to put in order, to bin, or to group by.
    expect(savable({ fn: "sum" }, words)).toBe(false);
    expect(savable({ fn: "last" }, words)).toBe(false);
    expect(savable({ kind: "chart", chartType: "histogram" }, words)).toBe(
      false,
    );
    const unsorted = [of("name", "text", "text", { noCompare: true })];
    expect(savable({ kind: "pivot" }, unsorted)).toBe(false);
  });

  it("refuses a chart grouped, or split in series, by a field it can no longer group by", () => {
    // Saved before the server refused it: the list keeps it, to be changed.
    const columns = [
      of("amount", "number", "number"),
      of("notes", "text", "long_text", { noGroup: true }),
    ];
    expect(savable({ kind: "chart", groupBy: "notes" }, columns)).toBe(false);
    expect(
      savable({ kind: "chart", groupBy: "amount", seriesBy: "notes" }, columns),
    ).toBe(false);
    expect(savable({ kind: "chart", groupBy: "amount" }, columns)).toBe(true);
  });

  it("holds a pivot table to its groups, though its chart was a histogram", () => {
    const unsorted = [of("amount", "number", "number", { noCompare: true })];
    expect(savable({ kind: "pivot", chartType: "histogram" }, unsorted)).toBe(
      false,
    );
  });
});
