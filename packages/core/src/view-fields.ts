/**
 * The order a view gives its fields, one rule for the screen, a file, paper
 * and a public link: the view's own, then any field it does not name. The
 * primary field comes first whatever the order: it names the row.
 */
export function inViewOrder<T extends { name: string }>(
  fields: readonly T[],
  order: readonly string[] | undefined,
  primary: string | undefined,
): T[] {
  const rank = new Map((order ?? []).map((name, index) => [name, index]));
  const last = rank.size;
  const rankOf = (field: T) =>
    field.name === primary ? -1 : (rank.get(field.name) ?? last);
  return [...fields].sort((one, other) => rankOf(one) - rankOf(other));
}
