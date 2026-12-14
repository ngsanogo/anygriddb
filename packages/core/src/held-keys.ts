import { cellText } from "./csv";

/**
 * The keys a value holds, people's or files' (`HeldKeys`): one, a list of
 * them, or the text a rollup joins them in. Neither holds a comma.
 */
export function keysIn(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .flatMap((item) => cellText(item).split(","))
    .map((key) => key.trim())
    .filter((key) => key !== "");
}
