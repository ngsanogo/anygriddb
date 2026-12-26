import { isLinkArray } from "../../lib/format";

/**
 * A link field's value in a row's history, by the titles of its rows. The
 * history keeps the ids of the rows linked (one id, or a list); each page of
 * it brings the titles of those its reader may read (`named`), and the row
 * as read holds the rows linked now, each with its title. What neither names
 * is counted. Undefined when the value is not a list of ids.
 */
export function linkedTitles(
  value: unknown,
  linkedNow: unknown,
  named: Readonly<Record<string, string>>,
): { titles: string[]; unnamed: number } | undefined {
  const ids =
    typeof value === "string"
      ? [value]
      : Array.isArray(value) &&
          value.every((item): item is string => typeof item === "string")
        ? value
        : undefined;
  if (!ids) return undefined;
  const known = new Map([
    ...Object.entries(named),
    ...(isLinkArray(linkedNow) ? linkedNow : []).map(
      (item) => [item.id, item.label] as const,
    ),
  ]);
  const titles = ids.flatMap((id) => known.get(id) ?? []);
  return { titles, unnamed: ids.length - titles.length };
}
