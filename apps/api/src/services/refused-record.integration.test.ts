/**
 * Which record of a batch a rule of the rows, or a value already used, keeps
 * out: named by its place, whichever way the batch is written.
 */
import { randomBytes } from "node:crypto";
import { AppError } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBindings } from "../auth/access.js";
import { addColumn, insertBase, insertTable } from "../data/schema-ops.js";
import { accountActor, quietDeps } from "../public-api/callers.test-helpers.js";
import {
  createRecords,
  saveRecords,
  updateRecords,
} from "../public-api/operations.js";
import type { Actor, PublicApiDeps } from "../public-api/types.js";
import { createTestDatabase } from "../test-database.js";

const suffix = randomBytes(6).toString("hex");
const DUPLICATE = "value_duplicate";
const BROKEN = "row_check_failed";

/** The code a batch was refused with and the record named, or "ok". */
async function refusal(write: Promise<unknown>) {
  try {
    await write;
    return "ok";
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { code: error.code, record: error.record };
  }
}

describe("the record a refused batch names", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let deps: PublicApiDeps;
  let owner: Actor;
  let tableId = "";
  const ids: Record<string, string> = {};

  type Fields = Record<string, unknown>;
  const add = (...records: Fields[]) =>
    createRecords(deps, owner, tableId, {
      records: records.map((fields) => ({ fields })),
    });
  const change = (...records: Array<[string, Fields]>) =>
    updateRecords(deps, owner, tableId, {
      records: records.map(([room, fields]) => ({ id: ids[room], fields })),
    });
  const save = (...records: Fields[]) =>
    saveRecords(deps, owner, tableId, {
      key: "code",
      records: records.map((fields) => ({ fields })),
    });

  beforeAll(async () => {
    const created = await createTestDatabase("refused_record");
    db = created.db;
    close = created.close;
    deps = quietDeps(db);
    owner = await accountActor(db, "Olive", suffix);
    const baseId = (await insertBase(db, owner.user.id, { name: "Inn" })).id;
    owner = { ...owner, bindings: await loadBindings(db, owner.user.id) };
    tableId = (
      await insertTable(db, owner.user.id, {
        baseId,
        name: "Rooms",
        columns: [
          { name: "code", label: "Code", fieldType: "text", unique: true },
          { name: "badge", label: "Badge", fieldType: "number", unique: true },
          { name: "beds", label: "Beds", fieldType: "number" },
        ],
      })
    ).id;
    await addColumn(db, owner.user.id, tableId, {
      name: "some_beds",
      label: "Has a bed",
      fieldType: "formula",
      formula: {
        op: "gt",
        left: { op: "col", name: "beds" },
        right: { op: "num", value: 0 },
      },
      config: { check: true },
    });
    const codes = ["A", "B", "C"];
    const made = await add(
      ...codes.map((code, index) => ({ code, badge: index + 1, beds: 1 })),
    );
    codes.forEach((code, index) => (ids[code] = made.records[index]?.id ?? ""));
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("is the first a rule reads false of, added, changed or saved by its key", async () => {
    expect(
      await refusal(
        add(
          { code: "D", beds: 1 },
          { code: "E", beds: 0 },
          { code: "F", beds: 0 },
        ),
      ),
    ).toEqual({ code: BROKEN, record: 1 });
    expect(
      await refusal(
        change(["C", { beds: 2 }], ["B", { beds: 2 }], ["A", { beds: 0 }]),
      ),
    ).toEqual({ code: BROKEN, record: 2 });
    // The first of the batch, whatever the order the table reads them in.
    expect(
      await refusal(change(["C", { beds: 0 }], ["A", { beds: 0 }])),
    ).toEqual({ code: BROKEN, record: 0 });
    // The records found are written before the others: the place is the batch's.
    expect(
      await refusal(save({ code: "G", beds: 0 }, { code: "A", beds: 3 })),
    ).toEqual({ code: BROKEN, record: 0 });
    expect(
      await refusal(
        save(
          { code: "G", beds: 2 },
          { code: "H", beds: 2 },
          { code: "A", beds: 0 },
        ),
      ),
    ).toEqual({ code: BROKEN, record: 2 });
  });

  it("is counted among all the changes, those that write no value included", async () => {
    expect(await refusal(change(["A", {}], ["B", { beds: 0 }]))).toEqual({
      code: BROKEN,
      record: 1,
    });
  });

  it("is the one whose value another row holds, or an earlier record gives", async () => {
    expect(
      await refusal(add({ code: "D", beds: 1 }, { code: "B", beds: 1 })),
    ).toEqual({ code: DUPLICATE, record: 1 });
    expect(
      await refusal(
        add(
          { code: "D", beds: 1 },
          { code: "E", beds: 1 },
          { code: "D", beds: 1 },
        ),
      ),
    ).toEqual({ code: DUPLICATE, record: 2 });
    // A record that keeps its own value is not at fault.
    expect(
      await refusal(
        change(
          ["A", { code: "A" }],
          ["B", { code: "B2" }],
          ["C", { code: "A" }],
        ),
      ),
    ).toEqual({ code: DUPLICATE, record: 2 });
    expect(
      await refusal(save({ code: "G", beds: 1 }, { code: "A", badge: 3 })),
    ).toEqual({ code: DUPLICATE, record: 1 });
    expect(
      await refusal(
        save({ code: "G", badge: 2, beds: 1 }, { code: "A", beds: 1 }),
      ),
    ).toEqual({ code: DUPLICATE, record: 0 });
  });
});
