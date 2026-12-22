/**
 * The theme's colours for a chart's series, in their fixed order: a series
 * takes the one of its place, in the drawing and beside its name.
 */
export const SERIES_COLOURS = [
  "var(--tdb-series-1)",
  "var(--tdb-series-2)",
  "var(--tdb-series-3)",
  "var(--tdb-series-4)",
  "var(--tdb-series-5)",
  "var(--tdb-series-6)",
  "var(--tdb-series-7)",
  "var(--tdb-series-8)",
] as const;

/** The colour of the series at this place. */
export function seriesColour(place: number): string {
  return SERIES_COLOURS[place % SERIES_COLOURS.length] ?? SERIES_COLOURS[0];
}
