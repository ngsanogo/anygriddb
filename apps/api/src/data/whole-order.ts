import { AppError } from "@anygriddb/core";

type Placed = { id: string; position: number };

/**
 * The places an order changes, in a list given whole: it names each item
 * once, and no other. What keeps its place is left out: nothing to write,
 * and nothing to say on the change trail.
 */
export function placesMoved(
  items: readonly Placed[],
  order: readonly string[],
): Placed[] {
  const held = new Map(items.map((item) => [item.id, item.position]));
  if (
    order.length !== held.size ||
    new Set(order).size !== order.length ||
    order.some((id) => !held.has(id))
  ) {
    throw new AppError("invalid_order");
  }
  return order.flatMap((id, position) =>
    held.get(id) === position ? [] : [{ id, position }],
  );
}
