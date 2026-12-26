import { t } from "@lingui/core/macro";

/** Which row of a batch was refused, by the number the view gives it. */
export function rowRefused(number: number | undefined): string | undefined {
  if (number === undefined) return undefined;
  return t`Row ${{ number: String(number) }} is the one refused.`;
}

/** What a notice says under its first line, one sentence after the other. */
export function sentences(
  ...said: ReadonlyArray<string | false | undefined>
): string | undefined {
  return said.filter(Boolean).join(" ") || undefined;
}
