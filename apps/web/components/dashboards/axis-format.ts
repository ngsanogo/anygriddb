import type { NumberFormat } from "../../lib/format";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** The steps a clock is read by, then days: 1, 2 and 5 of them, and so on. */
const CLOCK_STEPS = [1, 5, 15, 30]
  .map((minutes) => minutes * MINUTE)
  .concat([1, 2, 3, 6, 12].map((hours) => hours * HOUR));

/** How far apart the figures stand, `figures` of them at most. */
function durationStep(greatest: number, figures: number): number {
  const fits = (step: number) => greatest / step <= figures;
  const clock = CLOCK_STEPS.find(fits);
  if (clock !== undefined) return clock;
  for (let scale = DAY; ; scale *= 10) {
    const step = [1, 2, 5].map((days) => days * scale).find(fits);
    if (step !== undefined) return step;
  }
}

/**
 * Where an axis of durations writes its figures, in seconds: by minutes,
 * hours, or days rather than by thousands of seconds, the last one at its
 * end. A negative duration takes the same steps below zero.
 */
export function durationAxis(
  greatest: number,
  figures: number,
  least = 0,
): { interval: number; max: number; min?: number } {
  const hi = Math.max(0, greatest);
  const lo = Math.min(0, least);
  const interval = durationStep(Math.max(hi, -lo), figures);
  const max =
    hi === 0 && lo < 0 ? 0 : Math.max(1, Math.ceil(hi / interval)) * interval;
  if (lo >= 0) return { interval, max };
  return {
    interval,
    min: Math.floor(lo / interval) * interval,
    max,
  };
}

/**
 * A value on the chart's axis: short past ten thousand, with its
 * currency or its percent sign when the measured field has one.
 */
export function axisFormat(
  tag: string,
  fieldFormat: NumberFormat | undefined,
  percent: boolean,
): (value: number) => string {
  const money: Intl.NumberFormatOptions =
    fieldFormat?.style === "currency"
      ? { style: "currency", currency: fieldFormat.currency ?? "EUR" }
      : {};
  const make = (options: Intl.NumberFormatOptions) => {
    try {
      return new Intl.NumberFormat(tag, { ...money, ...options });
    } catch {
      // A currency code Intl does not take: the number alone.
      return new Intl.NumberFormat(tag, options);
    }
  };
  const short = make({ notation: "compact", maximumFractionDigits: 1 });
  const whole = make({ minimumFractionDigits: 0, maximumFractionDigits: 3 });
  const sign = percent || fieldFormat?.style === "percent" ? " %" : "";
  return (value) =>
    `${(Math.abs(value) >= 10_000 ? short : whole).format(value)}${sign}`;
}
