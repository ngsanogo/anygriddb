/**
 * Whether a date moved by a whole amount of a unit stays in the years 1 to
 * 9999, asked before the engine makes the sum: PostgreSQL, SQL Server and
 * Oracle raise past their calendar, and one row would refuse the read of
 * all, where MySQL and MariaDB answer a blank (ADR 0036). Each dialect gives
 * the parts of the date in its own words (`SqlDialect.addUnit`).
 */
import type { TimeUnit } from "./dialect";

/** The whole seconds of each unit whose length never changes. */
const SECONDS = {
  week: 604_800,
  day: 86_400,
  hour: 3600,
  minute: 60,
  second: 1,
} as const;

/** The last second of the year 9999, counted from the first of the year 1. */
const LAST_SECOND = 3_652_059 * SECONDS.day - 1;

/**
 * `year` and `month` are those of the date; `seconds` the whole seconds
 * from the first of the year 1 to it, and `amount` a number the engine
 * multiplies by a week's without overflow.
 */
export function staysInCalendar(
  parts: { year: string; month: string; seconds: string },
  amount: string,
  unit: TimeUnit,
): string {
  switch (unit) {
    case "year":
      return `${parts.year} + ${amount} between 1 and 9999`;
    case "month":
      return `${parts.year} * 12 + ${parts.month} + ${amount} between 13 and 120000`;
    default:
      return `${parts.seconds} + ${amount} * ${String(SECONDS[unit])} between 0 and ${String(LAST_SECOND)}`;
  }
}
