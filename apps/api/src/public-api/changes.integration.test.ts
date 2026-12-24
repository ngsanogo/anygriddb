/**
 * What changed in a table since a place (ADR 0232), against a real
 * database: a program that applies each answer to its copy ends with what
 * the table holds, whatever is written meanwhile.
 */
import { randomBytes } from "node:crypto";
import type { FilterGroup } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBindings } from "../auth/access.js";
import { keyRing } from "../auth/key-ring.js";
import { errorCode } from "../trpc/caller.test-helpers.js";
import type { setTableAcl } from "../data/acl.js";
import { withAudit } from "../data/audit-context.js";
import { loadEngine } from "../data/engine.js";
import { narrowOn } from "../data/rules.test-helpers.js";
import { addColumn, insertBase, insertTable } from "../data/schema-ops.js";
import { createView } from "../data/views.js";
import { createTestDatabase } from "../test-database.js";
import {
  openPlace,
  PLACE_STANDS_SECONDS,
  readChanges,
  sealPlace,
} from "./changes.js";
import {
  createRecords,
  deleteRecords,
  listChanges,
  listRecords,
  updateRecords,
} from "./operations.js";
import type { Actor, PublicApiDeps } from "./types.js";

const suffix = randomBytes(6).toString("hex");

type Answer = Awaited<ReturnType<typeof listChanges>>;

describe("what changed in a table since a place", () => {
  let db: Database;
  let url = "";
  let close: (() => Promise<void>) | undefined;
  let deps: PublicApiDeps;
  let owner: Actor;
  let baseId = "";

  async function person(name: string): Promise<Actor> {
    const email = `${name.toLowerCase()}-${suffix}@example.org`;
    const { id } = await db
      .insertInto("users")
      .values({ email, displayName: name })
      .returning("id")
      .executeTakeFirstOrThrow();
    return {
      user: {
        id,
        email,
        displayName: name,
        isAdmin: false,
        isSupport: false,
        isAuditor: false,
        instanceRoles: [],
      },
      bindings: [],
    };
  }

  /** A table of things, each a name, a count and a cost. */
  async function things(name: string) {
    return (
      await insertTable(db, owner.user.id, {
        baseId,
        name,
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "n", label: "N", fieldType: "number" },
          { name: "cost", label: "Cost", fieldType: "number" },
        ],
      })
    ).id;
  }

  /** A reader of the table, under the rule given. */
  async function reader(
    name: string,
    tableId: string,
    rule: Pick<
      Parameters<typeof setTableAcl>[2],
      "rowFilter" | "columns" | "viewIds"
    >,
  ): Promise<Actor> {
    const actor = await person(name);
    await withAudit(db, { userId: owner.user.id }, (tx) =>
      tx
        .insertInto("attributions")
        .values({
          userId: actor.user.id,
          role: "viewer",
          scope: "base",
          scopeId: baseId,
        })
        .execute(),
    );
    await narrowOn(db, owner.user.id, {
      tableId,
      userId: actor.user.id,
      ...rule,
    });
    return { ...actor, bindings: await loadBindings(db, actor.user.id) };
  }

  async function add(tableId: string, ...records: Record<string, unknown>[]) {
    const made = await createRecords(deps, owner, tableId, {
      records: records.map((fields) => ({ fields })),
    });
    return made.records.map((record) => record.id);
  }

  const change = (
    tableId: string,
    id: string,
    fields: Record<string, unknown>,
  ) => updateRecords(deps, owner, tableId, { records: [{ id, fields }] });

  const placeOfNow = async (actor: Actor, tableId: string) =>
    (await listChanges(deps, actor, tableId, {})).next;

  /**
   * A copy kept as a program keeps one: each answer applied, from the
   * place of the one before. The server's other databases hold the
   * horizon back for a moment: it asks until `until` says the copy is
   * there, or gives up.
   */
  async function follow(
    actor: Actor,
    tableId: string,
    from: string,
    copy: Map<string, Record<string, unknown>>,
    until: () => boolean,
    limit = 100,
  ) {
    const answers: Answer[] = [];
    let since = from;
    const end = Date.now() + 20_000;
    for (;;) {
      const answer = await listChanges(deps, actor, tableId, {
        since,
        limit,
      });
      answers.push(answer);
      for (const record of answer.records) copy.set(record.id, record.fields);
      for (const id of answer.gone) copy.delete(id);
      since = answer.next;
      if (answer.more) continue;
      if (until() || Date.now() > end) return { answers, next: since };
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  /** The table as a whole read gives it. */
  async function whole(actor: Actor, tableId: string) {
    const page = await listRecords(deps, actor, tableId, { limit: "1000" });
    return new Map(page.records.map((record) => [record.id, record.fields]));
  }

  beforeAll(async () => {
    const created = await createTestDatabase("changes");
    db = created.db;
    url = created.url;
    close = created.close;
    deps = {
      db,
      bus: { publish: () => Promise.resolve() } as never,
      publicUrl: "https://grid.example.org",
      keys: keyRing(randomBytes(32)),
      log: () => undefined,
    };
    owner = await person("Olive");
    baseId = (await insertBase(db, owner.user.id, { name: "Stock" })).id;
    owner = { ...owner, bindings: await loadBindings(db, owner.user.id) };
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("tells nothing without a place, and gives the place of now", async () => {
    const tableId = await things("First");
    await add(tableId, { title: "before" });
    const answer = await listChanges(deps, owner, tableId, {});
    expect(answer).toEqual({
      records: [],
      gone: [],
      next: expect.any(String) as string,
      more: false,
    });
  });

  it("brings a copy to what the table holds: added, changed, gone", async () => {
    const tableId = await things("Kept");
    const [kept = "", left = ""] = await add(
      tableId,
      { title: "kept", n: 1 },
      { title: "left", n: 2 },
    );
    const place = await placeOfNow(owner, tableId);
    const copy = await whole(owner, tableId);

    const [added = ""] = await add(tableId, { title: "added", n: 3 });
    await change(tableId, kept, { n: 10 });
    await change(tableId, kept, { n: 11 });
    await deleteRecords(deps, owner, tableId, [left]);

    const { answers } = await follow(
      owner,
      tableId,
      place,
      copy,
      () => copy.has(added) && !copy.has(left) && copy.get(kept)?.n === "11",
    );
    expect(copy).toEqual(await whole(owner, tableId));
    expect(copy.get(kept)).toEqual({ title: "kept", n: "11" });
    // Changed twice, the record is told once in the answer that tells it.
    const told = answers.flatMap((answer) => answer.records);
    expect(told.filter((record) => record.id === kept)).toHaveLength(1);
    expect(answers.flatMap((answer) => answer.gone)).toEqual([left]);
  });

  it("tells the same a change at a time as all at once", async () => {
    const tableId = await things("Paged");
    const place = await placeOfNow(owner, tableId);
    const ids = await add(
      tableId,
      ...Array.from({ length: 7 }, (_, index) => ({ n: index })),
    );
    await change(tableId, ids[2] ?? "", { n: 20 });
    await deleteRecords(deps, owner, tableId, [ids[4] ?? ""]);
    const expected = await whole(owner, tableId);

    const atOnce = new Map<string, Record<string, unknown>>();
    await follow(owner, tableId, place, atOnce, () => atOnce.size === 6);
    const oneByOne = new Map<string, Record<string, unknown>>();
    const { answers } = await follow(
      owner,
      tableId,
      place,
      oneByOne,
      () => true,
      1,
    );
    expect(atOnce).toEqual(expected);
    expect(oneByOne).toEqual(expected);
    // Nine events, one a call, and the call that finds none left.
    expect(answers.map((answer) => answer.more)).toEqual([
      ...Array.from({ length: 9 }, () => true),
      false,
    ]);
  });

  it("waits for a write begun before, and then misses neither", async () => {
    const tableId = await things("Open");
    const place = await placeOfNow(owner, tableId);
    // A transaction numbered before the write below, and still open.
    const earlier = new pg.Client({ connectionString: url });
    await earlier.connect();
    let later = "";
    try {
      await earlier.query("begin");
      await earlier.query("select pg_current_xact_id()");
      [later = ""] = await add(tableId, { title: "later" });
      const held = await listChanges(deps, owner, tableId, { since: place });
      expect(held.records).toEqual([]);
      // The place it gives does not pass the write it could not tell.
      const after = await listChanges(deps, owner, tableId, {
        since: held.next,
      });
      expect(after.records).toEqual([]);
      await earlier.query("commit");
      const copy = new Map<string, Record<string, unknown>>();
      await follow(owner, tableId, after.next, copy, () => copy.has(later));
      expect([...copy.keys()]).toEqual([later]);
    } finally {
      await earlier.end();
    }
  });

  it("says nothing of a change to a field the caller does not see", async () => {
    const tableId = await things("Hidden");
    const [id = ""] = await add(tableId, { title: "thing", n: 1, cost: 5 });
    const ada = await reader("Ada", tableId, {
      rowFilter: null,
      // A field a rule does not name is hidden with those it hides.
      columns: [
        { column: "title", access: "read" },
        { column: "n", access: "read" },
        { column: "cost", access: "hide" },
      ],
    });
    const place = await placeOfNow(ada, tableId);
    const mine = await placeOfNow(owner, tableId);

    await change(tableId, id, { cost: 6 });
    // The owner is told, so the change is under the horizon by then.
    const seen = new Map<string, Record<string, unknown>>();
    await follow(owner, tableId, mine, seen, () => seen.has(id));
    expect(seen.get(id)).toEqual({ title: "thing", n: "1", cost: "6" });
    const silent = await listChanges(deps, ada, tableId, { since: place });
    expect(silent.records).toEqual([]);
    expect(silent.gone).toEqual([]);

    await change(tableId, id, { n: 2, cost: 7 });
    const copy = new Map<string, Record<string, unknown>>();
    await follow(ada, tableId, silent.next, copy, () => copy.has(id));
    expect(copy.get(id)).toEqual({ title: "thing", n: "2" });
  });

  it("refuses whoever reads some rows only, or a field on some rows", async () => {
    const tableId = await things("Ruled");
    const large: FilterGroup = {
      conjunction: "and",
      conditions: [{ column: "n", op: "gt", value: 5 }],
    };
    const bob = await reader("Bob", tableId, { rowFilter: large, columns: [] });
    expect(await errorCode(listChanges(deps, bob, tableId, {}))).toBe(
      "changes_under_rules",
    );
    const cleo = await reader("Cleo", tableId, {
      rowFilter: null,
      columns: [
        { column: "title", access: "read" },
        { column: "n", access: "read" },
        { column: "cost", access: "read", rows: large },
      ],
    });
    expect(await errorCode(listChanges(deps, cleo, tableId, {}))).toBe(
      "changes_under_rules",
    );
    // Limited to a shared view, whose filter is their rule of rows.
    const view = await createView(
      db,
      (await loadEngine(db, tableId, () => true)).engine,
      owner.user.id,
      { tableId, name: "Large", viewType: "grid", ownerId: null },
    );
    const dan = await reader("Dan", tableId, {
      rowFilter: null,
      columns: [],
      viewIds: [view.id],
    });
    expect(await errorCode(listChanges(deps, dan, tableId, {}))).toBe(
      "changes_under_rules",
    );
    // Whoever reads every row is answered.
    expect(await errorCode(listChanges(deps, owner, tableId, {}))).toBe("ok");
  });

  it("loses a place when what a record holds changes, or with age", async () => {
    const tableId = await things("Lost");
    const other = await things("Other");
    const place = await placeOfNow(owner, tableId);
    const lost = (since: string, table = tableId) =>
      errorCode(listChanges(deps, owner, table, { since }));
    expect(await lost(place)).toBe("ok");
    // Another table's place says nothing of this one.
    expect(await lost(place, other)).toBe("changes_lost");
    // A year old, the trail may no longer hold what it asks for.
    const opened = openPlace(deps.keys, place);
    const aged = (seconds: number) =>
      sealPlace(deps.keys, { ...opened, at: opened.at - seconds });
    expect(await lost(aged(PLACE_STANDS_SECONDS - 60))).toBe("ok");
    expect(await lost(aged(PLACE_STANDS_SECONDS + 60))).toBe("changes_lost");
    // A field added is in every record, and no record changed.
    await addColumn(db, owner.user.id, tableId, {
      name: "colour",
      label: "Colour",
      fieldType: "text",
    });
    expect(await lost(place)).toBe("changes_lost");
    expect(await lost(await placeOfNow(owner, tableId))).toBe("ok");
  });

  it("takes no place but its own", async () => {
    const tableId = await things("Forged");
    const place = await placeOfNow(owner, tableId);
    const refused = (since: string) =>
      errorCode(listChanges(deps, owner, tableId, { since }));
    const [payload = "", mac = ""] = place.split(".");
    const moved = Buffer.from(
      Buffer.from(payload, "base64url").toString().replace(/^\d+/, "1"),
    ).toString("base64url");
    expect(await refused(`${moved}.${mac}`)).toBe("invalid_query");
    expect(await refused(payload)).toBe("invalid_query");
    expect(await refused("x")).toBe("invalid_query");
    // A list's own text for its next page is not a place.
    await add(tableId, { n: 1 }, { n: 2 });
    const page = await listRecords(deps, owner, tableId, { limit: "1" });
    expect(await refused(page.next ?? "")).toBe("invalid_query");
    expect(
      await errorCode(listChanges(deps, owner, tableId, { after: place })),
    ).toBe("invalid_query");
  });

  it("reads the events of its table alone, in one bounded statement", async () => {
    const tableId = await things("Mine");
    const other = await things("Theirs");
    const from = await readChanges(db, { tableId, limit: 5, changed: false });
    expect(from.changes).toEqual([]);
    const [mine = ""] = await add(tableId, { n: 1 });
    await add(other, { n: 1 }, { n: 2 });
    let read = await readChanges(db, {
      tableId,
      since: from,
      limit: 5,
      changed: true,
    });
    const end = Date.now() + 20_000;
    while (read.changes.length === 0 && Date.now() < end) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      read = await readChanges(db, {
        tableId,
        since: from,
        limit: 5,
        changed: true,
      });
    }
    expect(read.changes).toEqual([
      { recordId: mine, action: "insert", changed: null },
    ]);
    expect(read.more).toBe(false);
    expect(read.store).toMatch(/^\d+:\d+$/);
  });
});
