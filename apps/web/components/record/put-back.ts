/** What a change in a row's history says of the fields it changed. */
type Change = {
  /** The names of the fields it changed; none when the row only moved. */
  changed: readonly string[];
  /** A field's type; none for one the table no longer has. */
  typeOf: (name: string) => string | undefined;
  /** Whether the reader can put this field back alone. */
  puttable: (name: string) => boolean;
};

/**
 * Whether a change offers to put the whole row back, to someone who writes
 * its rows. Not when it changed one field that offers itself: the two would
 * do the same. Nor when it changed only links the row does not hold itself
 * (the rows that link to it, or a link of several to several): the server
 * puts none of those back.
 */
export function offersWholeRow({ changed, typeOf, puttable }: Change): boolean {
  const [first] = changed;
  if (first === undefined) return true;
  if (changed.length === 1 && puttable(first)) return false;
  return changed.some((name) => typeOf(name) !== "relation_many_to_many");
}
