/**
 * What a calendar's row writes when it is dropped on a day. It moves by
 * the days between the day it was taken on and that one, its end with its
 * start: a row of three days taken by its second day and dropped on the
 * next starts a day later, and still lasts three.
 */
import type { RowItem } from "../../lib/types";
import { barDragValues } from "./timeline-drag";
import { daysBetween, daysOf, type DayField } from "./view-days";

export function droppedOnDay(input: {
  row: RowItem;
  /** The day it is dropped on. */
  day: string;
  /** The day it was taken on, when it is one the row covers. */
  takenOn?: string | undefined;
  start: DayField;
  /** The end the view names, read to know the days the row covers. */
  end?: DayField | undefined;
  /** Whether the move writes that end: not one the table works out. */
  endMoves?: boolean;
}): Record<string, string> | null {
  const { row, day, takenOn, start, end } = input;
  const days = daysOf(row, start, end);
  if (!days) return null;
  const taken =
    takenOn !== undefined && takenOn >= days.from && takenOn <= days.to
      ? takenOn
      : days.from;
  const valueOf = (field: DayField) => {
    const value = row[field.name as keyof RowItem];
    return { ...field, value: typeof value === "string" ? value : null };
  };
  return barDragValues({
    grip: "move",
    days: daysBetween(taken, day),
    start: valueOf(start),
    end: end && input.endMoves ? valueOf(end) : undefined,
  });
}
