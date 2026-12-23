import { mentionMarkup, mentionSegments, plainMentions } from "@tableurdb/core";

/**
 * What a comment's field shows is not what it holds: it holds each mention
 * with its account's id (`@[Name](id)`), and shows `@Name`. The functions
 * here take places in what is shown, and answer what is held.
 */
type Segment = ReturnType<typeof mentionSegments>[number];

const shownOf = (segment: Segment): string =>
  segment.kind === "text" ? segment.text : `@${segment.name}`;

const written = (segments: readonly Segment[]): string =>
  segments
    .map((segment) =>
      segment.kind === "text"
        ? segment.text
        : mentionMarkup(segment.name, segment.userId),
    )
    .join("");

/** Where each mention is, in what the field shows. */
function mentionPlaces(body: string): Array<{ start: number; end: number }> {
  const places: Array<{ start: number; end: number }> = [];
  let start = 0;
  for (const segment of mentionSegments(body)) {
    const end = start + shownOf(segment).length;
    if (segment.kind === "mention") places.push({ start, end });
    start = end;
  }
  return places;
}

/** A part of the comment: a mention cut by either end is only its letters. */
function part(body: string, from: number, to: number): Segment[] {
  const kept: Segment[] = [];
  let start = 0;
  for (const segment of mentionSegments(body)) {
    const text = shownOf(segment);
    const end = start + text.length;
    if (end > from && start < to) {
      kept.push(
        start >= from && end <= to
          ? segment
          : {
              kind: "text",
              text: text.slice(Math.max(from - start, 0), to - start),
            },
      );
    }
    start = end;
  }
  return kept;
}

/** A comment once a part of it is replaced, and the caret after that part. */
type Edited = { body: string; caret: number };

function replaced(
  body: string,
  from: number,
  to: number,
  by: readonly Segment[],
): Edited {
  const before = written([...part(body, 0, from), ...by]);
  return {
    body: before + written(part(body, to, Number.POSITIVE_INFINITY)),
    caret: plainMentions(before).length,
  };
}

/** What changed between two texts, `most` letters at their end alike. */
function change(old: string, text: string, most: number) {
  let after = 0;
  const end = Math.min(old.length, text.length, most);
  while (after < end && old.at(-1 - after) === text.at(-1 - after)) after += 1;
  let from = 0;
  const room = Math.min(old.length, text.length) - after;
  while (from < room && old[from] === text[from]) from += 1;
  const typed = text.slice(from, text.length - after);
  return { from, to: old.length - after, typed };
}

/**
 * The comment once its field holds `text`, the caret at `caret`. What is
 * typed ends at the caret, which tells a letter typed after a name from the
 * name's own; a word corrected further back is found without it. A mention
 * nothing was typed in keeps its account; one written over becomes plain
 * letters; one a deletion bites into goes whole, or it would look like a
 * mention and tell nobody.
 */
export function typedComment(
  body: string,
  text: string,
  caret: number,
): Edited {
  const old = plainMentions(body);
  const least = change(old, text, old.length);
  const near = change(old, text, text.length - caret);
  const { typed, ...place } =
    near.typed.length > least.typed.length ? least : near;
  let { from, to } = place;
  if (typed === "") {
    for (const { start, end } of mentionPlaces(body)) {
      if (start < place.to && end > place.from) {
        from = Math.min(from, start);
        to = Math.max(to, end);
      }
    }
  }
  return replaced(body, from, to, [{ kind: "text", text: typed }]);
}

/** The `@query` being typed just before the caret, if any. */
export function mentionQuery(
  body: string,
  caret: number,
): { start: number; query: string } | null {
  const before = plainMentions(body).slice(0, caret);
  const match = /(^|\s)@([^\s@[\]()]{0,30})$/u.exec(before);
  if (!match) return null;
  const query = match[2] ?? "";
  const start = before.length - query.length - 1;
  // Someone already chosen is not being looked for.
  if (mentionPlaces(body).some((place) => place.start === start)) return null;
  return { start, query };
}

/** The comment once a person is chosen for the query before the caret. */
export function mentionedComment(
  body: string,
  start: number,
  caret: number,
  person: { id: string; displayName: string },
): Edited {
  return replaced(body, start, caret, [
    ...mentionSegments(mentionMarkup(person.displayName, person.id)),
    { kind: "text", text: " " },
  ]);
}
