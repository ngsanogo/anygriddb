/**
 * Characters a reader of the source cannot see: a byte order mark, the
 * marks and isolates that turn text right to left, the spaces and joiners
 * of no width, the invisible operators, a soft hyphen. Written as
 * themselves, a review shows nothing where they stand, an editor may drop
 * them unseen, and the direction marks can show a line in another order
 * than the one it runs in. A source writes them as escapes (`\ufeff`).
 */
const INVISIBLE =
  /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/u;

/** The numbers (from 1) of the lines of `text` that hold one. */
export function invisibleCharacters(text) {
  return text
    .split("\n")
    .flatMap((line, index) => (INVISIBLE.test(line) ? [index + 1] : []));
}
