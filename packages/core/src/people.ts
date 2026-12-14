import { cellText } from "./csv";

/**
 * The accounts a value of a people field names: one, a list of them, or
 * the text a rollup joins them in. An account's id holds no comma.
 */
export function personIds(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .flatMap((item) => cellText(item).split(","))
    .map((id) => id.trim())
    .filter((id) => id !== "");
}
