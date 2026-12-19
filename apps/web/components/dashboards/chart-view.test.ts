import * as echarts from "echarts/core";
import { describe, expect, it } from "vitest";
import { chartOption, namesOnAxis, type NamedChart } from "./chart-view";

// A chart is drawn by the library from what `chartOption` asks of it. A
// request it cannot place is not refused: it writes "NaN" where a number
// goes, and the browser draws that part at the corner, or not at all.
// These draw each kind of chart as the page does, without a browser, and
// read the drawing.
const context = {
  colors: {
    surface: "#ffffff",
    text: "#111827",
    muted: "#6b7280",
    grid: "#e5e7eb",
    series: [
      "#1f3fae",
      "#b3261e",
      "#0f766e",
      "#a16207",
      "#6d28d9",
      "#be185d",
      "#0369a1",
      "#4d7c0f",
    ],
    font: "IBM Plex Sans",
  },
  format: (value: number | null) => (value === null ? "" : String(value)),
  compact: (value: number) => String(value),
  durations: false,
  stacked: true,
  title: "Rows by week",
  dark: false,
  width: 350,
  hidden: new Set<number>(),
};

const weeks = ["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"];
const one = [{ name: "", values: [4, 6, null, 5] }];
const several = [
  { name: "Idea", values: [2, null, 1, 1] },
  { name: "Draft", values: [null, 1, 2, 2] },
  { name: "Review", values: [2, 1, 1, null] },
];

function data(patch: Partial<NamedChart>): NamedChart {
  return {
    chartType: "bar",
    fn: "count_all",
    keyTypes: { category: "date", series: null },
    categories: weeks,
    series: one,
    omitted: { categories: 0, series: 0 },
    ...patch,
  };
}

/** The drawing, as the SVG the page would hold. */
function drawn(chart: NamedChart, stacked = true): string {
  const instance = echarts.init(null, null, {
    renderer: "svg",
    ssr: true,
    width: 350,
    height: 160,
  });
  instance.setOption({
    ...chartOption(chart, { ...context, stacked }),
    animation: false,
  });
  const svg = instance.renderToSVGString();
  instance.dispose();
  return svg;
}

describe("chartOption", () => {
  it("places everything it draws, whatever the kind of chart", () => {
    const kinds: NamedChart["chartType"][] = [
      "bar",
      "bar_horizontal",
      "line",
      "area",
    ];
    for (const chartType of kinds) {
      for (const series of [one, several]) {
        const svg = drawn(data({ chartType, series }));
        expect(
          svg,
          `${chartType}, ${String(series.length)} series`,
        ).not.toContain("NaN");
      }
      // Series set side by side, or of a measure that does not add up.
      const apart = drawn(data({ chartType, series: several }), false);
      expect(apart, `${chartType}, not stacked`).not.toContain("NaN");
    }
    expect(
      drawn(
        data({
          chartType: "pie",
          series: [{ name: "%", values: [50, 30, 20, null] }],
        }),
      ),
    ).not.toContain("NaN");
    expect(
      drawn(
        data({
          chartType: "histogram",
          categories: ["0", "1", "2", "3"],
          bounds: { lo: 0, hi: 40 },
        }),
      ),
    ).not.toContain("NaN");
  });

  it("draws what is left when a series is taken off, each in its own colour", () => {
    const colours = (hidden: number[]) => {
      const option = chartOption(data({ series: several }), {
        ...context,
        hidden: new Set(hidden),
      });
      return (
        option.series as Array<{ name: string; itemStyle: { color: string } }>
      ).map((item) => [item.name, item.itemStyle.color]);
    };
    const [idea, draft, review] = colours([]);
    expect(idea?.[1]).toBe("#1f3fae");
    expect(colours([0])).toEqual([draft, review]);
    expect(colours([1])).toEqual([idea, review]);
    expect(colours([0, 1, 2])).toEqual([]);
  });

  it("goes by hours on an axis of durations, whether stacked or side by side", () => {
    const series = [
      { name: "Ada", values: [3_600, 7_200] },
      { name: "Grace", values: [7_200, 9_000] },
    ];
    const step = (stacked: boolean, durations = true) =>
      chartOption(data({ series }), { ...context, durations, stacked })
        .yAxis as { interval?: number; max?: number };
    expect(step(true)).toMatchObject({ interval: 3_600, max: 5 * 3_600 });
    expect(step(false)).toMatchObject({ interval: 1_800, max: 9_000 });
    expect(step(true, false)).not.toHaveProperty("interval");
  });

  it("writes a value beside its bar as its field is, short past ten thousand", () => {
    const option = chartOption(data({}), {
      ...context,
      format: (value) => `exact ${String(value)}`,
      compact: (value) => `short ${String(value)}`,
    });
    const [bar] = option.series as Array<{
      label: { formatter: (params: { value: number | null }) => string };
    }>;
    const written = (value: number | null) => bar?.label.formatter({ value });
    expect(written(24.98)).toBe("exact 24.98");
    expect(written(12_500)).toBe("short 12500");
    expect(written(null)).toBe("");
  });

  it("draws at once a labelled line that starts with no value", () => {
    const animated = (values: Array<number | null>, others = 0) => {
      const series = [
        { name: "Line", values },
        ...Array.from({ length: others }, (_, index) => ({
          name: `Other ${String(index)}`,
          values: [1, 2, 3, 4],
        })),
      ];
      const option = chartOption(data({ chartType: "line", series }), context);
      return (option.series as Array<{ animation?: boolean }>)[0]?.animation;
    };
    expect(animated([null, 2, 3, 4])).toBe(false);
    // A line with a first value appears as any other, a gap further on
    // or an empty end included.
    expect(animated([1, null, 3, null])).toBeUndefined();
    // Past four lines none has an end label, so nothing needs a place.
    expect(animated([null, 2, 3, 4], 4)).toBeUndefined();
  });

  it("draws no legend for a single series: its title names it", () => {
    const svg = drawn(
      data({
        chartType: "line",
        series: [{ name: "Rows", values: [1, 2, 3, 4] }],
      }),
    );
    expect(svg).not.toContain(">Rows<");
  });
});

describe("the names on a chart's axis", () => {
  it("gives each bar its own, cut to the room between two", () => {
    expect(namesOnAxis(460, 3, false)).toEqual({
      width: 124,
      overflow: "truncate",
      interval: 0,
    });
  });

  it("leaves some out when there is no room to read them all", () => {
    expect(namesOnAxis(460, 12, false)).toEqual({
      width: 96,
      overflow: "truncate",
    });
    expect(namesOnAxis(0, 0, false).interval).toBeUndefined();
  });

  it("leaves horizontal bars more than half of the width", () => {
    expect(namesOnAxis(340, 5, true).width).toBe(136);
    expect(namesOnAxis(60, 5, true).width).toBe(48);
  });

  it("asks for a font by its name, which is what its texts are measured in", () => {
    const option = chartOption(data({}), context);
    expect(option.textStyle).toMatchObject({ fontFamily: "IBM Plex Sans" });
  });

  it("keeps a long name inside the drawing", () => {
    const name = "Pont de la Bergeronnette-des-Ruisseaux";
    for (const chartType of ["bar", "bar_horizontal"] as const) {
      const svg = drawn(
        data({
          chartType,
          categories: [name, "Source", "Lock"],
          series: [{ name: "", values: [1, 2, 3] }],
        }),
      );
      expect(svg, chartType).not.toContain(`>${name}<`);
      expect(svg, chartType).toContain(">Pont de");
      // The names beside it are still there.
      expect(svg, chartType).toContain(">Source<");
      expect(svg, chartType).toContain(">Lock<");
    }
  });
});
