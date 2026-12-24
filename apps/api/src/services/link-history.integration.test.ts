/**
 * What a write of many rows leaves in the history of a row they all name:
 * one event, from what it listed before the write to what it lists after,
 * whether the rows are made, deleted or put back.
 */
import { randomBytes } from "node:crypto";
import { readLongList } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBindings } from "../auth/access.js";
import { addRelation } from "../data/relations.js";
import { readByIds } from "../data/rows.js";
import { insertBase, insertTable } from "../data/schema-ops.js";
import { recordingBus } from "../realtime/recording-bus.test-helpers.js";
import { createTestDatabase } from "../test-database.js";
import {
  createRows,
  deleteRows,
  findLiveTable,
  loadRowScope,
  restoreRows,
  updateRows,
} from "./rows.js";
import { revertRow } from "./revert-row.js";

const suffix = randomBytes(6).toString("hex");
const META = { source: "test" };

describe("a row that many rows name", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let owner = "";
  let teams = "";
  let people = "";
  let skills = "";
  let team = "";
  let skill = "";
  let first = "";
  let joined: string[] = [];

  const deps = () => ({ db, bus: recordingBus().bus, log: () => undefined });
  const scopeOf = async (id: string) => {
    const table = await findLiveTable(db, id);
    if (!table) throw new Error("no table");
    return loadRowScope(
      db,
      { userId: owner, bindings: await loadBindings(db, owner) },
      table,
    );
  };
  /** The field of `tableId` that lists the rows linked to it. */
  const shownOn = async (tableId: string) => {
    const scope = await scopeOf(tableId);
    const column = scope.engine.table.columns.find(
      (item) => item.relation?.direction === "inverse",
    );
    if (!column) throw new Error("no field shows the links");
    return column.name;
  };
  /** A row's events in the order they were written. */
  const eventsOf = (tableId: string, rowId: string) =>
    db
      .selectFrom("auditEvents")
      .select(["action", "oldValue", "newValue"])
      .where("tableId", "=", tableId)
      .where("recordId", "=", rowId)
      .orderBy("writeOrder")
      .execute();
  /** What one field of an event names, sorted. */
  const named = (value: unknown, field: string) =>
    [...((value as Record<string, string[]> | null)?.[field] ?? [])].sort();
  /** What a row lists in a field, as a read gives it, sorted. */
  const listed = async (tableId: string, rowId: string, field: string) => {
    const [row] = await readByIds(
      db,
      (await scopeOf(tableId)).engine,
      [rowId],
      "UTC",
      [field],
    );
    return ((row?.[field] ?? []) as Array<{ id: string }>)
      .map((item) => item.id)
      .sort();
  };
  /** The events `write` leaves on a row, in their order. */
  const leftBy = async (
    tableId: string,
    rowId: string,
    write: () => Promise<unknown>,
  ) => {
    const before = (await eventsOf(tableId, rowId)).length;
    await write();
    return (await eventsOf(tableId, rowId)).slice(before);
  };
  const person = (links: Array<{ column: string; targetIds: string[] }>) => ({
    values: { title: "A person" },
    links,
  });

  beforeAll(async () => {
    const created = await createTestDatabase("link_history");
    db = created.db;
    close = created.close;
    owner = (
      await db
        .insertInto("users")
        .values({ email: `owner-${suffix}@example.org`, displayName: "Owner" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    const baseId = (await insertBase(db, owner, { name: "Crew" })).id;
    const table = async (name: string) =>
      (
        await insertTable(db, owner, {
          baseId,
          name,
          columns: [{ name: "title", label: "Title", fieldType: "text" }],
        })
      ).id;
    teams = await table("Teams");
    people = await table("People");
    skills = await table("Skills");
    await addRelation(db, owner, {
      tableId: people,
      name: "team",
      kind: "one_to_many",
      targetTableId: teams,
      twoWay: true,
    });
    await addRelation(db, owner, {
      tableId: people,
      name: "skills",
      kind: "many_to_many",
      targetTableId: skills,
      twoWay: true,
    });
    [team = ""] = await createRows(
      deps(),
      await scopeOf(teams),
      [{ values: { title: "Ledger" } }],
      META,
    );
    [skill = ""] = await createRows(
      deps(),
      await scopeOf(skills),
      [{ values: { title: "Audit" } }],
      META,
    );
    [first = ""] = await createRows(
      deps(),
      await scopeOf(people),
      [
        person([
          { column: "team", targetIds: [team] },
          { column: "skills", targetIds: [skill] },
        ]),
      ],
      META,
    );
  }, 120_000);
  afterAll(async () => {
    await close?.();
  });

  it("lists the rows one write makes in one event of the row they name", async () => {
    const field = await shownOn(teams);
    const theirs = await shownOn(skills);
    let skillEvents: Awaited<ReturnType<typeof eventsOf>> = [];
    const teamEvents = await leftBy(teams, team, async () => {
      skillEvents = await leftBy(skills, skill, async () => {
        joined = await createRows(
          deps(),
          await scopeOf(people),
          // One names them in capitals: the same rows all the same.
          Array.from({ length: 5 }, (_, index) =>
            person([
              {
                column: "team",
                targetIds: [index ? team : team.toUpperCase()],
              },
              {
                column: "skills",
                targetIds: [index ? skill : skill.toUpperCase()],
              },
            ]),
          ),
          META,
        );
      });
    });
    // Before, five events each, every one carrying the whole list again.
    expect(teamEvents).toHaveLength(1);
    expect(named(teamEvents[0]?.oldValue, field)).toEqual([first]);
    expect(named(teamEvents[0]?.newValue, field)).toEqual(
      [first, ...joined].sort(),
    );
    expect(await listed(teams, team, field)).toEqual(
      named(teamEvents[0]?.newValue, field),
    );
    expect(skillEvents).toHaveLength(1);
    expect(named(skillEvents[0]?.oldValue, theirs)).toEqual([first]);
    expect(named(skillEvents[0]?.newValue, theirs)).toEqual(
      [first, ...joined].sort(),
    );
  });

  it("takes them out in one event, and puts them back in one", async () => {
    const field = await shownOn(teams);
    const theirs = await shownOn(skills);
    const scope = await scopeOf(people);
    for (const [write, before, after] of [
      [
        () => deleteRows(deps(), scope, joined, META),
        [first, ...joined],
        [first],
      ],
      [
        () => restoreRows(deps(), scope, joined, META),
        [first],
        [first, ...joined],
      ],
    ] as const) {
      let skillEvents: Awaited<ReturnType<typeof eventsOf>> = [];
      const teamEvents = await leftBy(teams, team, async () => {
        skillEvents = await leftBy(skills, skill, write);
      });
      expect(teamEvents).toHaveLength(1);
      // A restore's said each row's list without that row alone.
      expect(named(teamEvents[0]?.oldValue, field)).toEqual([...before].sort());
      expect(named(teamEvents[0]?.newValue, field)).toEqual([...after].sort());
      expect(await listed(teams, team, field)).toEqual([...after].sort());
      expect(skillEvents).toHaveLength(1);
      expect(
        named(skillEvents[0]?.newValue, theirs).length -
          named(skillEvents[0]?.oldValue, theirs).length,
      ).toBe(after.length - before.length);
    }
  });

  it("writes a link changed alone in the history of each row it shows on", async () => {
    const field = await shownOn(teams);
    const theirs = await shownOn(skills);
    const [other = ""] = await createRows(
      deps(),
      await scopeOf(teams),
      [{ values: { title: "Archive" } }],
      META,
    );
    const before = await listed(teams, team, field);
    let mine: Awaited<ReturnType<typeof eventsOf>> = [];
    let skillEvents: Awaited<ReturnType<typeof eventsOf>> = [];
    const otherEvents = await leftBy(teams, other, async () => {
      skillEvents = await leftBy(skills, skill, async () => {
        mine = await leftBy(people, first, async () =>
          updateRows(
            deps(),
            await scopeOf(people),
            [
              {
                rowId: first,
                values: {},
                links: [
                  { column: "team", targetIds: [other] },
                  { column: "skills", targetIds: [] },
                ],
              },
            ],
            META,
          ),
        );
      });
    });
    expect(named(otherEvents[0]?.newValue, field)).toEqual([first]);
    expect(otherEvents).toHaveLength(1);
    expect(await listed(teams, team, field)).toEqual(
      before.filter((id) => id !== first),
    );
    expect(skillEvents).toHaveLength(1);
    expect(named(skillEvents[0]?.oldValue, theirs)).toContain(first);
    expect(named(skillEvents[0]?.newValue, theirs)).not.toContain(first);
    // The edited row's own list is in its history too.
    expect(
      mine.map((event) => [
        named(event.oldValue, "skills"),
        named(event.newValue, "skills"),
      ]),
    ).toContainEqual([[skill], []]);
  });

  it("keeps what changes in a long list, not the list again", async () => {
    const field = await shownOn(teams);
    const theirs = await shownOn(skills);
    const [crowd = ""] = await createRows(
      deps(),
      await scopeOf(teams),
      [{ values: { title: "Crowd" } }],
      META,
    );
    const [craft = ""] = await createRows(
      deps(),
      await scopeOf(skills),
      [{ values: { title: "Craft" } }],
      META,
    );
    const both = person([
      { column: "team", targetIds: [crowd] },
      { column: "skills", targetIds: [craft] },
    ]);
    const add = async (count: number) =>
      createRows(
        deps(),
        await scopeOf(people),
        Array.from({ length: count }, () => both),
        META,
      );
    const many = await add(150);
    let one: string[] = [];
    let skillEvents: Awaited<ReturnType<typeof eventsOf>> = [];
    const [joinedOne] = await leftBy(teams, crowd, async () => {
      skillEvents = await leftBy(skills, craft, async () => {
        one = await add(1);
      });
    });
    for (const [event, name] of [
      [joinedOne, field],
      [skillEvents[0], theirs],
    ] as const) {
      expect(event?.oldValue).toEqual({ [name]: { count: 150, removed: [] } });
      expect(event?.newValue).toEqual({ [name]: { count: 151, added: one } });
    }
    const gone = many.slice(0, 2);
    const [leftTwo] = await leftBy(teams, crowd, async () =>
      deleteRows(deps(), await scopeOf(people), gone, META),
    );
    expect(leftTwo?.newValue).toEqual({ [field]: { count: 149, added: [] } });
    const lost = readLongList(
      (leftTwo?.oldValue as Record<string, unknown> | undefined)?.[field],
    );
    expect(lost?.count).toBe(151);
    expect([...(lost?.removed ?? [])].sort()).toEqual([...gone].sort());
    // Put back, they are in the list again: nothing is read from the trail.
    await restoreRows(deps(), await scopeOf(people), gone, META);
    expect(await listed(teams, crowd, field)).toEqual([...many, ...one].sort());
  });

  it("puts back no change of the links a row does not hold", async () => {
    const [crowd = ""] = await createRows(
      deps(),
      await scopeOf(teams),
      [{ values: { title: "Kept elsewhere" } }],
      META,
    );
    await createRows(
      deps(),
      await scopeOf(people),
      [person([{ column: "team", targetIds: [crowd] }])],
      META,
    );
    const { id: eventId } = await db
      .selectFrom("auditEvents")
      .select("id")
      .where("tableId", "=", teams)
      .where("recordId", "=", crowd)
      .where("action", "=", "update")
      .executeTakeFirstOrThrow();
    await expect(
      revertRow(deps(), await scopeOf(teams), {
        recordId: crowd,
        eventId,
        seen: { tableurdb_updated_at: null },
      }),
    ).rejects.toMatchObject({ code: "revert_unavailable" });
  });

  it("leaves the named row's history as it was when the write is refused", async () => {
    const events = (await eventsOf(teams, team)).length;
    await expect(
      createRows(
        deps(),
        await scopeOf(people),
        [
          person([{ column: "team", targetIds: [team] }]),
          person([
            {
              column: "team",
              targetIds: ["00000000-0000-4000-8000-000000000000"],
            },
          ]),
        ],
        META,
      ),
    ).rejects.toMatchObject({ code: "unknown_row" });
    expect(await eventsOf(teams, team)).toHaveLength(events);
  });
});
