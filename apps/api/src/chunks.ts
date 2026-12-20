/** A list cut into parts of `size`, the last one shorter. */
export function chunks<T>(items: readonly T[], size: number): T[][] {
  const list: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    list.push(items.slice(start, start + size));
  }
  return list;
}
