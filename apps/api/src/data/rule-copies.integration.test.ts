/**
 * The rules of members and groups in a base brought back, against a real
 * database: a condition on a field the new base does not have holds on no
 * row, and still on none once a field is made there under that name.
 */
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type FilterGroup, madeNames, REMOVED_FIELD } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBindings } from "../auth/access.js";
import { DiskStore } from "../files/index.js";
import { addLocalGroupMember, createLocalGroup } from "../scim/groups.js";
import { createTestDatabase } from "../test-database.js";
import { listTableAcls, readerEngine, setTableAcl } from "./acl.js";
import { withAudit } from "./audit-context.js";
import { loadEngine } from "./engine.js";
import { makeRestorePoint, restoreFromPoint } from "./restore-points.js";
import { insertRows, readPage } from "./rows.js";
import { narrowOn } from "./rules.test-helpers.js";
import { addColumn, insertBase, insertTable } from "./schema-ops.js";
import { setTableRole } from "./sharing.js";
import { trashColumn } from "./trash.js";

/** The rows titled A, and those a field says nothing of. */
const orEmpty = (column: string): FilterGroup => ({
  conjunction: "or",
  conditions: [
    { column: "title", op: "is", value: "A" },
    { column, op: "is_empty" },
  ],
});
const large: FilterGroup = {
  conjunction: "and",
  conditions: [{ column: "double", op: "gt", value: 2 }],
};

describe("the rules of a base brought back", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let files: DiskStore;
  const ids = { owner: "", ada: "", bob: "", grace: "" };
  let baseId = "";

  const tableRow = (id: string) =>
    db
      .selectFrom("dataTables")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
  /** The titles someone reads of a table, hidden ones as null. */
  async function titles(userId: string, tableId: string) {
    const { engine } = await readerEngine(db, tableId, {
      userId,
      bindings: await loadBindings(db, userId),
    });
    const page = await readPage(db, engine, { limit: 10 }, { total: false });
    return page.rows.map((row) => row.title ?? null);
  }

  beforeAll(async () => {
    const created = await createTestDatabase("rule-copies");
    db = created.db;
    close = created.close;
    files = new DiskStore(await mkdtemp(join(tmpdir(), "tableurdb-files-")));
    for (const name of ["owner", "ada", "bob", "grace"] as const) {
      ids[name] = (
        await db
          .insertInto("users")
          .values({ email: `${name}@example.com`, displayName: name })
          .returning("id")
          .executeTakeFirstOrThrow()
      ).id;
    }
    baseId = (await insertBase(db, ids.owner, { name: "Wards" })).id;
  }, 120_000);
  afterAll(async () => {
    await close?.();
  });

  it("never take up a field made later under the name of one left out", async () => {
    const { owner, ada, bob, grace } = ids;
    await withAudit(db, { userId: owner }, (tx) =>
      tx
        .insertInto("attributions")
        .values(
          [ada, bob].map((userId) => ({
            userId,
            role: "viewer" as const,
            scope: "base" as const,
            scopeId: baseId,
          })),
        )
        .execute(),
    );
    const tableId = (
      await insertTable(db, owner, {
        baseId,
        name: "Patients",
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "qty", label: "Qty", fieldType: "number" },
          { name: "ward", label: "Ward", fieldType: "text" },
        ],
      })
    ).id;
    await addColumn(db, owner, tableId, {
      name: "double",
      label: "Double",
      fieldType: "formula",
      formula: {
        op: "mul",
        left: { op: "col", name: "qty" },
        right: { op: "num", value: 2 },
      },
    });
    const { engine } = await loadEngine(db, tableId, () => true);
    await insertRows(
      db,
      engine,
      {
        userId: owner,
        baseId,
        tableId,
        physicalName: (await tableRow(tableId)).physicalName,
        reason: null,
        source: "web",
      },
      [
        { title: "A", qty: 1, ward: "North" },
        { title: "B", qty: 2, ward: "South" },
      ],
    );
    // Ada reads by a field that goes, Bob by one the copy makes last, and
    // Grace, through a group, a field by the one that goes.
    await narrowOn(db, owner, {
      tableId,
      userId: ada,
      rowFilter: orEmpty("ward"),
      columns: [],
    });
    await narrowOn(db, owner, {
      tableId,
      userId: bob,
      rowFilter: large,
      columns: [],
    });
    const { id: groupId } = await createLocalGroup(db, owner, {
      displayName: "Night",
      description: null,
    });
    await addLocalGroupMember(db, owner, { groupId, userId: grace });
    await setTableRole(
      db,
      owner,
      { id: tableId, baseId },
      { groupId },
      "viewer",
    );
    await setTableAcl(db, owner, {
      tableId,
      groupId,
      rowFilter: null,
      columns: [
        { column: "title", access: "read", rows: orEmpty("ward") },
        { column: "ward", access: "read" },
      ],
    });
    expect(await titles(ada, tableId)).toEqual(["A"]);
    expect(await titles(bob, tableId)).toEqual(["B"]);
    expect(await titles(grace, tableId)).toEqual(["A", null]);

    await trashColumn(db, owner, await tableRow(tableId), "ward");
    const readers = [ada, bob, grace];
    const read = (id: string) =>
      Promise.all(readers.map((userId) => titles(userId, id)));
    expect(await read(tableId)).toEqual([["A"], ["B"], ["A", null]]);
    const deps = { db, files, maxRows: 100 };
    const point = await makeRestorePoint(deps, { userId: owner, baseId });
    const restored = await restoreFromPoint(
      { ...deps, maxFileBytes: 1024, names: madeNames() },
      { userId: owner, restorePointId: point.id, name: "Wards again" },
    );
    const copy = (
      await db
        .selectFrom("dataTables")
        .select("id")
        .where("baseId", "=", restored.baseId)
        .executeTakeFirstOrThrow()
    ).id;
    const rules = await listTableAcls(db, copy);
    expect(
      rules.find((rule) => "userId" in rule && rule.userId === ada),
    ).toEqual(expect.objectContaining({ rowFilter: orEmpty(REMOVED_FIELD) }));
    expect(
      rules.find((rule) => "userId" in rule && rule.userId === bob),
    ).toEqual(expect.objectContaining({ rowFilter: large }));
    expect(
      rules
        .find((rule) => "groupId" in rule)
        ?.columns.map((entry) => [entry.column, entry.access]),
    ).toEqual([
      [REMOVED_FIELD, "hide"],
      ["title", "read"],
    ]);

    await addColumn(db, owner, copy, {
      name: "ward",
      label: "Ward",
      fieldType: "text",
    });
    expect(await titles(owner, copy)).toEqual(["A", "B"]);
    expect(await read(copy)).toEqual([["A"], ["B"], ["A", null]]);
  });
});
