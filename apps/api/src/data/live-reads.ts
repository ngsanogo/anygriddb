import { MAX_READ_LIMIT, type ReadSpec } from "@tableurdb/core";

// A client's live rows read whole, where a page cannot simply start after
// the key of the last row given: each page is a statement of its own, and
// the client's application writes between two of them.

const PAGE = MAX_READ_LIMIT;

type Named = { id: string };

/** Reads a page, with the count of all its rows when `counted` asks it. */
type PageReader<Row extends Named> = (
  spec: ReadSpec,
  counted?: boolean,
) => Promise<{ rows: Row[]; total: number | null }>;

type PageTaker<Row extends Named> = (rows: Row[]) => Promise<void>;

type WholeSpec = Omit<ReadSpec, "limit" | "offset" | "after">;

/** Rows each page reads again of the one before: as many may go between. */
const OVERLAP = 100;

/**
 * A client's live rows in a sort's order, each once. Rows come, go and move
 * between two pages, and an offset then skips as many or gives them twice:
 * each page starts a little before the end of the last, what was given is
 * not given again, and once the order is read to its end the keys are read
 * in theirs, which nothing moves. The rows still missing come last.
 */
export async function readMoving<Row extends Named>(
  read: PageReader<Row>,
  give: PageTaker<Row>,
  base: WholeSpec,
): Promise<void> {
  const given = new Set<string>();
  const giveNew = (rows: Row[]) => {
    const fresh = rows.filter((row) => !given.has(row.id));
    for (const row of fresh) given.add(row.id);
    return give(fresh);
  };
  for (let offset = 0; ; offset += PAGE - OVERLAP) {
    const { rows } = await read({ ...base, limit: PAGE, offset });
    await giveNew(rows);
    if (rows.length === PAGE) continue;
    // One statement read them all: nothing moved under it.
    if (offset === 0) return;
    break;
  }
  const { sort: _sort, groupBy: _groupBy, newestFirst: _, ...kept } = base;
  // A search looks in the fields read: without one, the keys are enough.
  const keys: WholeSpec = base.search ? kept : { ...kept, fields: [] };
  let after: string | undefined;
  for (;;) {
    const { rows } = await read({
      ...keys,
      limit: PAGE,
      ...(after === undefined ? {} : { after }),
    });
    const missing = rows.map((row) => row.id).filter((id) => !given.has(id));
    if (missing.length > 0) {
      const spec = { ...base, rowIds: missing, limit: missing.length };
      await giveNew((await read(spec)).rows);
    }
    if (rows.length < PAGE) return;
    after = rows.at(-1)?.id;
  }
}

/**
 * The rows of a client's view without a key, named by their content and
 * read in its order. Rows alike share a name, and a page that started after
 * it left out those past the page's end: the last name of a full page is
 * read whole with the next one, and one that fills a page by itself is
 * counted, its rows being the same.
 */
export async function readAlike<Row extends Named>(
  read: PageReader<Row>,
  give: PageTaker<Row>,
  base: WholeSpec,
): Promise<void> {
  let after: string | undefined;
  for (;;) {
    const { rows } = await read({
      ...base,
      limit: PAGE,
      ...(after === undefined ? {} : { after }),
    });
    const last = rows.at(-1);
    if (!last || rows.length < PAGE) return give(rows);
    const whole = rows.filter((row) => row.id !== last.id);
    if (whole.length > 0) {
      await give(whole);
      after = whole.at(-1)?.id;
      continue;
    }
    const one = { ...base, rowIds: [last.id], limit: 1 };
    let left = (await read(one, true)).total ?? rows.length;
    for (; left > 0; left -= PAGE) {
      await give(
        Array.from({ length: Math.min(left, PAGE) }, () => ({ ...last })),
      );
    }
    after = last.id;
  }
}
