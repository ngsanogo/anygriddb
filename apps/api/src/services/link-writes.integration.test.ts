/**
 * What a link may name, on a migrated database: rows its writer sees on
 * the other side, where reading them is enough; and, where the field
 * keeps to a selection, rows inside it, the links already there staying
 * when the selection changes. Whatever writes the link: a new row, a
 * row's update, its list of links or what changes in it.
 */
import { randomBytes, randomUUID } from "node:crypto";
import type { LinkSelection } from "@anygriddb/core";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBindings } from "../auth/access.js";
import { setMemberRole } from "../data/members.js";
import { addRelation, linkCandidates } from "../data/relations.js";
import { readByIds } from "../data/rows.js";
import { narrowOn } from "../data/rules.test-helpers.js";
import { insertBase, insertTable, updateColumn } from "../data/schema-ops.js";
import { setTableRole } from "../data/sharing.js";
import { purgeItem } from "../data/trash.js";
import { createView, loadView, trashView, updateView } from "../data/views.js";
import { noFiles } from "../jobs.test-helpers.js";
import { recordingBus } from "../realtime/recording-bus.test-helpers.js";
import { createTestDatabase } from "../test-database.js";
import {
  createRows,
  findLiveTable,
  loadRowScope,
  replaceLinks,
  updateRows,
} from "./rows.js";
import { ownerOf } from "../data/views.test-helpers.js";

const suffix = randomBytes(6).toString("hex");
const { bus, published } = recordingBus();
const META = { source: "test" };

describe("what a link may name", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let owner = "";
  let editor = "";
  let baseId = "";
  let shelves = "";
  let books = "";
  const shelf: Record<string, string> = {};

  const deps = () => ({ db, bus, log: () => undefined });
  const scopeOf = async (id: string, userId: string) => {
    const table = await findLiveTable(db, id);
    if (!table) throw new Error("no table");
    return loadRowScope(
      db,
      { userId, bindings: await loadBindings(db, userId) },
      table,
    );
  };
  /** What a write answers: `ok`, or the code it was refused with. */
  const answer = (work: Promise<unknown>) =>
    work.then(
      () => "ok",
      (error: unknown) => (error as { code?: string }).code ?? String(error),
    );
  const book = async (userId: string, targetIds: readonly string[]) => {
    const [id] = await createRows(
      deps(),
      await scopeOf(books, userId),
      [
        {
          values: { title: "A book" },
          links: [{ column: "shelf", targetIds: [...targetIds] }],
        },
      ],
      META,
    );
    return id ?? "";
  };
  /** The shelves a book is on, by name. */
  const on = async (bookId: string) => {
    const [row] = await readByIds(
      db,
      (await scopeOf(books, owner)).engine,
      [bookId],
      "UTC",
      ["shelf"],
    );
    const ids = ((row?.shelf ?? []) as Array<{ id: string }>).map(
      (item) => item.id,
    );
    return Object.keys(shelf)
      .filter((name) => ids.includes(shelf[name] ?? ""))
      .sort();
  };

  beforeAll(async () => {
    const created = await createTestDatabase("link_writes");
    db = created.db;
    close = created.close;
    [owner, editor] = (
      await db
        .insertInto("users")
        .values(
          ["owner", "editor"].map((name) => ({
            email: `${name}-${suffix}@example.org`,
            displayName: name,
          })),
        )
        .returning("id")
        .execute()
    ).map((row) => row.id) as [string, string];
    baseId = (await insertBase(db, owner, { name: "Library" })).id;
    await setMemberRole(db, owner, { baseId, userId: editor, role: "editor" });
    shelves = (
      await insertTable(db, owner, {
        baseId,
        name: "Shelves",
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "state", label: "State", fieldType: "text" },
        ],
      })
    ).id;
    books = (
      await insertTable(db, owner, {
        baseId,
        name: "Books",
        columns: [{ name: "title", label: "Title", fieldType: "text" }],
      })
    ).id;
    await addRelation(db, owner, {
      tableId: books,
      name: "shelf",
      kind: "many_to_many",
      targetTableId: shelves,
    });
    for (const [title, state] of [
      ["open", "open"],
      ["also", "open"],
      ["closed", "closed"],
      ["hidden", "open"],
    ] as const) {
      const [id] = await createRows(
        deps(),
        await scopeOf(shelves, owner),
        [{ values: { title, state } }],
        META,
      );
      shelf[title] = id ?? "";
    }
    // The editor writes the books, and reads the shelves but one.
    await narrowOn(db, owner, {
      tableId: shelves,
      userId: editor,
      rowFilter: {
        conjunction: "and",
        conditions: [{ column: "title", op: "is_not", value: "hidden" }],
      },
      columns: [],
    });
    await setTableRole(
      db,
      owner,
      { id: shelves, baseId },
      { userId: editor },
      "viewer",
    );
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("links the rows its writer reads on the other side, and no other", async () => {
    const id = await book(editor, [shelf.open ?? ""]);
    expect(await on(id)).toEqual(["open"]);
    expect(await answer(book(editor, [shelf.hidden ?? ""]))).toBe(
      "access_denied",
    );
    const scope = await scopeOf(books, editor);
    for (const link of [
      { column: "shelf", targetIds: [shelf.open ?? "", shelf.hidden ?? ""] },
      { column: "shelf", add: [shelf.hidden ?? ""], remove: [] },
    ]) {
      expect(await answer(replaceLinks(deps(), scope, id, link, META))).toBe(
        "access_denied",
      );
    }
    expect(
      await answer(
        updateRows(
          deps(),
          scope,
          [
            {
              rowId: id,
              values: {},
              links: [{ column: "shelf", targetIds: [shelf.hidden ?? ""] }],
            },
          ],
          META,
        ),
      ),
    ).toBe("access_denied");
    // Nor takes away a link to a row it does not see.
    const placed = await book(owner, [shelf.open ?? "", shelf.hidden ?? ""]);
    expect(
      await answer(
        replaceLinks(
          deps(),
          scope,
          placed,
          { column: "shelf", add: [], remove: [shelf.hidden ?? ""] },
          META,
        ),
      ),
    ).toBe("access_denied");
    expect(await on(placed)).toEqual(["hidden", "open"]);
    expect(await on(id)).toEqual(["open"]);
    // What it sees, it adds, and the books' grids are told.
    const before = published.length;
    await replaceLinks(
      deps(),
      scope,
      id,
      { column: "shelf", add: [shelf.also ?? ""], remove: [] },
      META,
    );
    expect(await on(id)).toEqual(["also", "open"]);
    expect(published.slice(before)).toContainEqual({
      channel: `grid:${books}`,
      message: { type: "rows", channel: books, op: "update", rowIds: [id] },
    });
  });

  it("keeps a field's selection, and the links already there when it changes", async () => {
    const table = await findLiveTable(db, books);
    if (!table) throw new Error("no table");
    await updateColumn(db, owner, table, {
      name: "shelf",
      config: {
        selectFrom: {
          filter: {
            conjunction: "and",
            conditions: [{ column: "state", op: "is", value: "open" }],
          },
        },
      },
    });
    expect(await answer(book(owner, [shelf.closed ?? ""]))).toBe(
      "link_outside_selection",
    );
    const id = await book(owner, [shelf.open ?? ""]);
    // The open shelf leaves the selection: its link stays, and goes with
    // whatever is added beside it, but nothing outside is added.
    await updateRows(
      deps(),
      await scopeOf(shelves, owner),
      [{ rowId: shelf.open ?? "", values: { state: "closed" } }],
      META,
    );
    const scope = await scopeOf(books, owner);
    await updateRows(
      deps(),
      scope,
      [
        {
          rowId: id,
          values: {},
          links: [
            {
              column: "shelf",
              targetIds: [shelf.open ?? "", shelf.also ?? ""],
            },
          ],
        },
      ],
      META,
    );
    expect(await on(id)).toEqual(["also", "open"]);
    for (const link of [
      { column: "shelf", add: [shelf.closed ?? ""], remove: [] },
      {
        column: "shelf",
        targetIds: [shelf.open ?? "", shelf.also ?? "", shelf.closed ?? ""],
      },
    ]) {
      expect(await answer(replaceLinks(deps(), scope, id, link, META))).toBe(
        "link_outside_selection",
      );
    }
    expect(
      await answer(
        updateRows(
          deps(),
          scope,
          [
            {
              rowId: id,
              values: {},
              links: [{ column: "shelf", targetIds: [shelf.closed ?? ""] }],
            },
          ],
          META,
        ),
      ),
    ).toBe("link_outside_selection");
    expect(await on(id)).toEqual(["also", "open"]);
  });

  it("chooses from a shared view of the linked table as it reads now, and from none once it is gone", async () => {
    const table = await findLiveTable(db, books);
    if (!table) throw new Error("no table");
    await addRelation(db, owner, {
      tableId: books,
      name: "pick",
      kind: "many_to_many",
      targetTableId: shelves,
    });
    const engineOf = async (id: string) => (await scopeOf(id, owner)).engine;
    const titled = (value: string) => ({
      filter: {
        conjunction: "and" as const,
        conditions: [{ column: "title", op: "is" as const, value }],
      },
    });
    const view = async (name: string, ownerId: string | null, on = shelves) =>
      (
        await createView(db, await engineOf(on), owner, {
          tableId: on,
          name,
          viewType: "grid",
          config: titled("also"),
          ownerId,
        })
      ).id;
    const [shared, personal, elsewhere, trashed] = [
      await view("Also", null),
      await view("Mine", owner),
      await view("Books", null, books),
      await view("Gone", null),
    ];
    await trashView(db, owner, await loadView(db, trashed));
    const select = (selectFrom: LinkSelection) =>
      answer(
        updateColumn(db, owner, table, {
          name: "pick",
          config: { selectFrom },
        }),
      );
    // Only a view shared on the linked table, in use, is taken.
    for (const id of [personal, elsewhere, trashed, randomUUID()]) {
      expect(await select({ view: id })).toBe("invalid_link_selection");
    }
    expect(
      await select({
        filter: {
          conjunction: "and",
          conditions: [{ column: "nowhere", op: "is", value: "x" }],
        },
      }),
    ).toBe("unknown_column");
    expect(await select({ view: shared })).toBe("ok");
    const offered = async () => {
      const engine = await engineOf(books);
      const column = engine.table.columns.find((item) => item.name === "pick");
      if (!column) throw new Error("no field");
      return (await linkCandidates(db, engine, column, undefined, 10))
        .map((row) => row.label)
        .sort();
    };
    const pick = async (targetIds: string[]) =>
      answer(
        createRows(
          deps(),
          await scopeOf(books, owner),
          [
            {
              values: { title: "Picked" },
              links: [{ column: "pick", targetIds }],
            },
          ],
          META,
        ),
      );
    expect(await offered()).toEqual(["also"]);
    expect(await pick([shelf.also ?? ""])).toBe("ok");
    // One row of the view and one outside it: refused whole.
    expect(await pick([shelf.also ?? "", shelf.closed ?? ""])).toBe(
      "link_outside_selection",
    );
    // The view's filter changed: the field takes what it shows now.
    await updateView(
      db,
      await engineOf(shelves),
      ownerOf(owner),
      await loadView(db, shared),
      { config: titled("closed") },
    );
    expect(await offered()).toEqual(["closed"]);
    expect(await pick([shelf.also ?? ""])).toBe("link_outside_selection");
    expect(await pick([shelf.closed ?? ""])).toBe("ok");
    // The view in the trash, then deleted for good: nothing is offered,
    // nothing linked, rather than every row.
    await trashView(db, owner, await loadView(db, shared));
    for (let gone = 0; gone < 2; gone += 1) {
      expect(await answer(offered())).toBe("invalid_link_selection");
      expect(await pick([shelf.closed ?? ""])).toBe("invalid_link_selection");
      await purgeItem(
        { db, files: noFiles, log: () => undefined },
        { kind: "view", id: shared, actorId: owner },
      );
    }
  });
});
