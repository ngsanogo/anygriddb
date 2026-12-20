/**
 * Runs each piece of work once those given before it have ended, whatever
 * came of them: a change worked out from what is saved then reads what the
 * change before it left, and none of two quick ones is lost.
 */
export function inTurn(): <Result>(
  work: () => Promise<Result>,
) => Promise<Result> {
  let last: Promise<unknown> = Promise.resolve();
  return (work) => {
    const turn = last.then(work);
    last = turn.catch(() => undefined);
    return turn;
  };
}

/** `list` with `item` in it or out of it, once, the others as they are. */
export const withChoice = <Item>(
  list: readonly Item[],
  item: Item,
  chosen: boolean,
): Item[] => [
  ...list.filter((other) => other !== item),
  ...(chosen ? [item] : []),
];
