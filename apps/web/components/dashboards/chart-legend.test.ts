import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartLegend } from "./chart-legend";

i18n.load("en", {});
i18n.activate("en");

const legend = (hidden: number[]) =>
  renderToStaticMarkup(
    createElement(
      I18nProvider,
      { i18n },
      createElement(ChartLegend, {
        names: ["Jo Doe", "Ana", "Jo Doe"],
        hidden: new Set(hidden),
        onToggle: () => undefined,
        line: false,
      }),
    ),
  );

describe("a chart's legend", () => {
  it("names each series beside its colour, two of one name included", () => {
    const markup = legend([]);
    expect(markup.match(/<li/g)).toHaveLength(3);
    expect(markup.match(/>Jo Doe</g)).toHaveLength(2);
    for (const colour of [1, 2, 3]) {
      expect(markup).toContain(`var(--tdb-series-${String(colour)})`);
    }
  });

  it("says which series are on the chart, and which were taken off", () => {
    const pressed = [...legend([1]).matchAll(/aria-pressed="(\w+)"/g)].map(
      (match) => match[1],
    );
    expect(pressed).toEqual(["true", "false", "true"]);
  });
});
