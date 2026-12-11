/**
 * A lookup or a rollup reads another table through a link: only someone
 * who may read that table makes one, on a link and a field that are there.
 */
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withAudit } from "../data/audit-context.js";
import { baseWorld, type BaseWorld } from "./base-world.test-helpers.js";
import { enrollTotp, errorCode } from "./caller.test-helpers.js";

describe("a lookup or a rollup made", () => {
  let world: BaseWorld;
  let db: Database;
  let owner: BaseWorld["owner"];
  /** Holds their own table only, and may change its fields. */
  let keeper: BaseWorld["viewer"];
  let baseId = "";
  /** The keeper's own table, linked to one they cannot read. */
  let notes = "";
  let salaries = "";
  /** The field the link made on the linked table. */
  let inverse = "";

  /** A role on one table of the base, and on nothing else of it. */
  const grantTable = (role: "owner" | "viewer", tableId: string) =>
    withAudit(db, { userId: world.ownerId, source: "web" }, (tx) =>
      tx
        .insertInto("attributions")
        .values({
          userId: world.viewerId,
          role,
          scope: "table",
          scopeId: tableId,
        })
        .execute(),
    );

  const fieldsOf = async (tableId: string) =>
    (
      await db
        .selectFrom("dataColumns")
        .select("name")
        .where("tableId", "=", tableId)
        .orderBy("name")
        .execute()
    ).map((column) => column.name);

  beforeAll(async () => {
    world = await baseWorld("catalog_fields", "Payroll");
    ({ db, owner, viewer: keeper, baseId } = world);
    // An owner, of one table too, signs in with a second factor.
    await enrollTotp(keeper);
    salaries = (
      await owner.call().catalog.createTable({
        baseId,
        name: "Salaries",
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "pay", label: "Pay", fieldType: "number" },
        ],
      })
    ).id;
    notes = (
      await owner.call().catalog.createTable({
        baseId,
        name: "Notes",
        columns: [{ name: "title", label: "Title", fieldType: "text" }],
      })
    ).id;
    const before = await fieldsOf(salaries);
    await owner.call().catalog.addRelation({
      tableId: notes,
      name: "salary",
      label: "Salary",
      kind: "many_to_many",
      targetTableId: salaries,
      twoWay: true,
      inverseLabel: "Noted in",
    });
    inverse = (await fieldsOf(salaries)).find(
      (name) => !before.includes(name),
    ) as string;
    const {
      ids: [paid],
    } = await owner.call().rows.insertMany({
      tableId: salaries,
      rows: [{ title: "Ada", pay: "7310" }],
    });
    const {
      ids: [note],
    } = await owner.call().rows.insertMany({
      tableId: notes,
      rows: [{ title: "Review" }],
    });
    await owner.call().rows.setLinks({
      tableId: notes,
      rowId: note ?? "",
      column: "salary",
      targetIds: [paid ?? ""],
    });
    // The keeper may change the fields of their own table, and nothing
    // else of the base: not even read the table their link leads to.
    await withAudit(db, { userId: world.ownerId, source: "web" }, (tx) =>
      tx
        .deleteFrom("attributions")
        .where("userId", "=", world.viewerId)
        .where("scope", "=", "base")
        .execute(),
    );
    await grantTable("owner", notes);
  }, 120_000);

  afterAll(async () => {
    await world.close();
  });

  it("is refused through a link to a table its maker cannot read", async () => {
    expect(inverse).toBeTruthy();
    const fields = await fieldsOf(notes);
    expect(
      await errorCode(
        keeper.call().catalog.addLookup({
          tableId: notes,
          name: "pay_seen",
          relation: "salary",
          target: "pay",
        }),
      ),
    ).toBe("access_denied");
    expect(
      await errorCode(
        keeper.call().catalog.addRollup({
          tableId: notes,
          name: "pay_total",
          relation: "salary",
          target: "pay",
          fn: "sum",
        }),
      ),
    ).toBe("access_denied");
    expect(await fieldsOf(notes)).toEqual(fields);
    // Nor does the link itself show them what it leads to.
    const page = await keeper.call().rows.read({ tableId: notes, limit: 10 });
    expect(page.rows[0]?.salary).toEqual([]);
  });

  it("refuses what is not a link, a field that is not there, a link as target, a sum of a text, and a label taken", async () => {
    const fields = await fieldsOf(notes);
    const lookup = (relation: string, target: string) =>
      errorCode(
        owner.call().catalog.addLookup({ tableId: notes, relation, target }),
      );
    expect(await lookup("title", "pay")).toBe("invalid_relation");
    expect(await lookup("nothing", "pay")).toBe("invalid_relation");
    expect(await lookup("salary", "nothing")).toBe("unknown_column");
    expect(await lookup("salary", inverse)).toBe("invalid_relation");
    expect(
      await errorCode(
        owner.call().catalog.addRollup({
          tableId: notes,
          relation: "salary",
          target: "title",
          fn: "sum",
        }),
      ),
    ).toBe("invalid_formula");
    // A label another field has, whatever its case.
    expect(
      await errorCode(
        owner.call().catalog.addLookup({
          tableId: notes,
          label: "TITLE",
          relation: "salary",
          target: "pay",
        }),
      ),
    ).toBe("column_already_exists");
    expect(await fieldsOf(notes)).toEqual(fields);
  });

  it("builds on no link or field in the trash", async () => {
    await owner.call().catalog.addColumn({
      tableId: salaries,
      name: "bonus",
      label: "Bonus",
      fieldType: "number",
    });
    await owner.call().catalog.deleteColumn({
      tableId: salaries,
      name: "bonus",
    });
    expect(
      await errorCode(
        owner.call().catalog.addLookup({
          tableId: notes,
          relation: "salary",
          target: "bonus",
        }),
      ),
    ).toBe("unknown_column");
    await owner.call().catalog.addRelation({
      tableId: notes,
      name: "former",
      label: "Former",
      kind: "many_to_many",
      targetTableId: salaries,
    });
    await owner.call().catalog.deleteColumn({ tableId: notes, name: "former" });
    expect(
      await errorCode(
        owner.call().catalog.addLookup({
          tableId: notes,
          relation: "former",
          target: "pay",
        }),
      ),
    ).toBe("invalid_relation");
  });

  it("is made once its maker may read the linked table, and reads it", async () => {
    await grantTable("viewer", salaries);
    const made = await keeper.call().catalog.addLookup({
      tableId: notes,
      relation: "salary",
      target: "pay",
    });
    expect(made.name).toBeTruthy();
    const page = await keeper.call().rows.read({ tableId: notes, limit: 10 });
    expect(JSON.stringify(page.rows[0]?.[made.name])).toContain("7310");
    await keeper.call().catalog.addRollup({
      tableId: notes,
      name: "pay_total",
      relation: "salary",
      target: "pay",
      fn: "sum",
    });
  });

  it("links no table to one of another base, even for who owns both", async () => {
    const elsewhere = (
      await owner.call().catalog.createBase({ name: "Elsewhere" })
    ).id;
    const outside = (
      await owner.call().catalog.createTable({
        baseId: elsewhere,
        name: "Outside",
        columns: [{ name: "title", label: "Title", fieldType: "text" }],
      })
    ).id;
    for (const twoWay of [false, true]) {
      expect(
        await errorCode(
          owner.call().catalog.addRelation({
            tableId: notes,
            name: "outside",
            label: "Outside",
            kind: "one_to_many",
            targetTableId: outside,
            twoWay,
          }),
        ),
      ).toBe("invalid_relation");
    }
    expect(await fieldsOf(notes)).not.toContain("outside");
  });
});
