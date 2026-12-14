/**
 * The names of a chart's series, beside their colours, above the chart and
 * outside its drawing: they take the lines they need, and the chart what
 * is left. Each one hides or shows its series.
 */
import { useLingui } from "@lingui/react/macro";
import { Tooltip, cn } from "@anygriddb/ui";
import { seriesColour } from "./series-colours";

export function ChartLegend(props: {
  names: readonly string[];
  /** The places of the series taken off the chart. */
  hidden: ReadonlySet<number>;
  onToggle: (place: number) => void;
  /** A line's mark is as thick as the line. */
  line: boolean;
}) {
  const { t } = useLingui();
  return (
    <ul
      aria-label={t`Series`}
      className="flex max-h-2/5 shrink-0 flex-wrap gap-x-3 overflow-y-auto text-xs"
    >
      {props.names.map((name, place) => {
        const shown = !props.hidden.has(place);
        return (
          // By its place: two people may share a name.
          <li key={place} className="min-w-0 max-w-full">
            <Tooltip content={name}>
              <button
                type="button"
                aria-pressed={shown}
                onClick={() => props.onToggle(place)}
                className={cn(
                  "flex min-h-6 max-w-full items-center gap-1.5 rounded hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  !shown && "text-muted-foreground line-through",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "w-3 shrink-0 rounded-[1px] contrast-own",
                    props.line ? "h-0.5" : "h-2",
                    !shown && "opacity-30",
                  )}
                  style={{ background: seriesColour(place) }}
                />
                <span className="truncate">{name}</span>
              </button>
            </Tooltip>
          </li>
        );
      })}
    </ul>
  );
}
