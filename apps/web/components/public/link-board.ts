import { kanbanStacks } from "../views/kanban-stacks";

/**
 * How a kanban's link lays out its board, worked out from what it read:
 * which stacks it shows, and which fields a card shows of its row.
 */

/** How many fields a card shows under its name when its view names none. */
const CARD_FIELDS = 4;

type BoardStack = { id: string; label: string; color?: string; count: number };

/**
 * The stacks a link's board shows, each with its rows' count: the app's
 * own, in their order. Nothing is carried on a link, so the stack of no
 * value has no use while it holds no row; an option's keeps its place,
 * unless its view hides the empty ones.
 */
export function boardStacks(
  options: ReadonlyArray<{ name: string; color?: string }>,
  counted: ReadonlyArray<{ value: string; count: number }>,
  hideEmpty: boolean,
): BoardStack[] {
  const counts = new Map(counted.map(({ value, count }) => [value, count]));
  return kanbanStacks(options, counts)
    .map((stack) => ({ ...stack, count: counts.get(stack.id) ?? 0 }))
    .filter((stack) => stack.count > 0 || (stack.id !== "" && !hideEmpty));
}

/**
 * The fields a card shows under its row's name: those its view names, in
 * its order, else the first the link shows. Never the name's own field;
 * nor, unless the view names it, the one the card's stack already says.
 */
export function boardCardFields<Column extends { name: string }>(
  columns: readonly Column[],
  card: {
    title: Column | undefined;
    stack: string;
    named: readonly string[] | undefined;
  },
): Column[] {
  if (card.named?.length) {
    return card.named
      .map((name) => columns.find((column) => column.name === name))
      .filter((column): column is Column => column !== undefined)
      .filter((column) => column !== card.title);
  }
  return columns
    .filter((column) => column !== card.title && column.name !== card.stack)
    .slice(0, CARD_FIELDS);
}
