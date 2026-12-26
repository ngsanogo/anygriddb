/**
 * The rows a history names by their titles once they are no longer linked,
 * through the real router on a migrated database: read by the rules of who
 * looks, never past them.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@tableurdb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiToken } from "../auth/tokens.js";
import { addRelation } from "../data/relations.js";
import { narrowOn } from "../data/rules.test-helpers.js";
import { insertBase, insertTable } from "../data/schema-ops.js";
import { writeSettings } from "../settings.js";
import { createTestDatabase } from "../test-database.js";
import { joinBase, plainBrowsers } from "./caller.test-helpers.js";

const suffix = randomBytes(6).toString("hex");

describe("the rows a history names", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  const page = plainBrowsers(() => db)();
  const ids = { owner: "", rita: "" };
  const tokens = { owner: "", rita: "" };
  let sessions = "";
  let roomsTable = "";
  let sessionId = "";
  const rooms: Record<string, string> = {};

  const as = (who: keyof typeof tokens) =>
    page.call({ authorization: `Bearer ${tokens[who]}` });
  const linked = async (who: keyof typeof tokens) => {
    const history = await as(who).rows.audit({
      tableId: sessions,
      recordId: sessionId,
    });
    return Object.values(history.linked).sort();
  };

  beforeAll(async () => {
    const created = await createTestDatabase("history_links");
    db = created.db;
    close = created.close;
    for (const name of Object.keys(ids) as Array<keyof typeof ids>) {
      ids[name] = (
        await db
          .insertInto("users")
          .values({ email: `${name}-${suffix}@example.org`, displayName: name })
          .returning("id")
          .executeTakeFirstOrThrow()
      ).id;
      tokens[name] = (
        await createApiToken(db, ids[name], name, { days: 1 })
      ).token;
    }
    await writeSettings(db, ids.owner, { mfaScope: "admins" });
    const baseId = (await insertBase(db, ids.owner, { name: "Fair" })).id;
    const table = async (name: string) =>
      (
        await insertTable(db, ids.owner, {
          baseId,
          name,
          columns: [
            { name: "name", label: "Name", fieldType: "text" },
            { name: "floor", label: "Floor", fieldType: "number" },
          ],
        })
      ).id;
    sessions = await table("Sessions");
    roomsTable = await table("Rooms");
    const relation = (name: string, kind: "one_to_many" | "many_to_many") =>
      addRelation(db, ids.owner, {
        tableId: sessions,
        name,
        label: name,
        kind,
        targetTableId: roomsTable,
      });
    await relation("room", "one_to_many");
    await relation("spare", "many_to_many");
    const names = ["Amber", "Birch", "Cedar", "Dune"];
    const made = await as("owner").rows.insertMany({
      tableId: roomsTable,
      rows: names.map((name, floor) => ({ name, floor })),
    });
    names.forEach((name, index) => (rooms[name] = made.ids[index] ?? ""));
    sessionId = (
      await as("owner").rows.insert({
        tableId: sessions,
        values: { name: "Opening" },
      })
    ).id;
    const link = (column: string, names: string[]) =>
      as("owner").rows.setLinks({
        tableId: sessions,
        rowId: sessionId,
        column,
        targetIds: names.map((name) => rooms[name] ?? ""),
      });
    await link("room", ["Amber"]);
    // Linked still: the last change alone names it.
    await link("room", ["Dune"]);
    await link("spare", ["Birch", "Cedar"]);
    await link("spare", []);
    await joinBase(db, { baseId, userId: ids.rita, role: "editor" });
    // Rita reads the rooms of the ground floor and the first alone.
    await narrowOn(db, ids.owner, {
      tableId: roomsTable,
      userId: ids.rita,
      rowFilter: {
        conjunction: "and",
        conditions: [{ column: "floor", op: "lt", value: 2 }],
      },
      viewIds: null,
      columns: [],
    });
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("gives the title of a row linked once, by one field or by a list", async () => {
    expect(await linked("owner")).toEqual(["Amber", "Birch", "Cedar", "Dune"]);
  });

  it("leaves out a row its reader may not read, and one deleted since", async () => {
    expect(await linked("rita")).toEqual(["Amber", "Birch"]);
    await as("owner").rows.deleteMany({
      tableId: roomsTable,
      rowIds: [rooms.Birch ?? ""],
    });
    expect(await linked("rita")).toEqual(["Amber"]);
  });
});
