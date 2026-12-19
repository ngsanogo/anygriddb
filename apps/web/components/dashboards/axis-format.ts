import type { NumberFormat } from "../../lib/format";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** The steps a clock is read by, then days: 1, 2 and 5 of them, and so on. */
const CLOCK_STEPS = [1, 5, 15, 30]
  .map((minutes) => minutes * MINUTE)
  .concat([1, 2, 3, 6, 12].map((hours) => hours * HOUR));

/**
 * How far apart, in seconds, the figures of an axis of durations stand: by
 * hours or minutes rather than thousands of seconds, `figures` at most.
 */
export function durationStep(greatest: number, figures: number): number {
  const fits = (step: number) => greatest / step <= figures;
  const clock = CLOCK_STEPS.find(fits);
  if (clock !== undefined) return clock;
  for (let scale = DAY; ; scale *= 10) {
    const step = [1, 2, 5].map((days) => days * scale).find(fits);
    if (step !== undefined) return step;
  }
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
