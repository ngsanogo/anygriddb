/**
 * The theme's colours for a chart's series, in their fixed order: a series
 * takes the one of its place, in the drawing and beside its name.
 */
export const SERIES_COLOURS = [
  "var(--ag-series-1)",
  "var(--ag-series-2)",
  "var(--ag-series-3)",
  "var(--ag-series-4)",
  "var(--ag-series-5)",
  "var(--ag-series-6)",
  "var(--ag-series-7)",
  "var(--ag-series-8)",
] as const;

/** The colour of the series at this place. */
export function seriesColour(place: number): string {
  return SERIES_COLOURS[place % SERIES_COLOURS.length] ?? SERIES_COLOURS[0];
}
