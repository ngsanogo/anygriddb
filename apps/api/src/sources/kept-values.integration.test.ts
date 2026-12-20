/**
 * The fields AnyGridDB keeps for a client's rows (ADR 0046) through a
 * row's life: added with it, verified with it, in the trash with it and
 * back from there.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readPage } from "../data/rows.js";
import {
  createRows,
  deleteRows,
  restoreRows,
  updateRows,
} from "../services/rows.js";
import {
  type ClientSource,
  clientSource,
} from "./client-source.test-helpers.js";
import { readExternalAudit, settleExternalWrites } from "./writes.js";

describe("a value kept beside a client's row", () => {
  let source: ClientSource;
  let label = "";
  let note = "";
  const web = { source: "web" } as const;

  beforeAll(async () => {
    source = await clientSource({
      name: "kept_values",
      table: "orders",
      tables: (role) => [
        "create table orders (id int primary key, label text)",
        "insert into orders values (1, 'Open'), (2, 'Bare')",
        `grant select, insert, update, delete on orders to ${role}`,
      ],
      writes: { update: true, insert: true, delete: true },
      kept: ["Note"],
    });
    label = source.field("label");
    note = source.kept[0] ?? "";
  });

  afterAll(async () => {
    await source.close();
  });

  const read = async (rowId: string) =>
    (
      await readPage(
        source.db,
        source.scope.engine,
        { rowIds: [rowId], limit: 1, timeZone: "UTC" },
        { total: false },
      )
    ).rows[0];

  const fieldId = async () =>
    (
      await source.db
        .selectFrom("dataColumns")
        .select("id")
        .where("tableId", "=", source.tableId)
        .where("name", "=", note)
        .executeTakeFirstOrThrow()
    ).id;

  it("is added with its row, and the addition is verified", async () => {
    const id = source.field("id");
    await createRows(
      source.services(),
      source.scope,
      [{ values: { [id]: "7", [label]: "New", [note]: "Call back" } }],
      web,
    );
    expect(await read("7")).toMatchObject({ [note]: "Call back" });
    await settleExternalWrites(source.db, () => undefined);
    const added = await source.db
      .selectFrom("externalWriteSteps as s")
      .innerJoin("externalWrites as w", "w.id", "s.writeId")
      .select("s.step")
      .where("w.tableId", "=", source.tableId)
      .where("w.action", "=", "insert")
      .orderBy("s.at")
      .execute();
    expect(added.map(({ step }) => step)).toEqual(["applied", "confirmed"]);
  });

  it("goes to the trash with its row, and comes back with it", async () => {
    await updateRows(
      source.services(),
      source.scope,
      [{ rowId: "1", values: { [note]: "Paid twice" } }],
      web,
    );
    await deleteRows(source.services(), source.scope, ["1"], web);
    const [deleted] = await readExternalAudit(source.db, source.tableId, "1");
    expect(deleted).toMatchObject({
      action: "delete",
      oldValue: { [label]: "Open", [note]: "Paid twice" },
    });
    await restoreRows(source.services(), source.scope, ["1"], web);
    expect(await read("1")).toMatchObject({
      [label]: "Open",
      [note]: "Paid twice",
    });
  });

  it("keeps what a delete of an older version did not record", async () => {
    await deleteRows(source.services(), source.scope, ["2"], web);
    await source.db
      .insertInto("externalEnrichmentValues")
      .values({
        tableId: source.tableId,
        rowId: "2",
        values: { [await fieldId()]: "Still there" },
      })
      .execute();
    await restoreRows(source.services(), source.scope, ["2"], web);
    expect(await read("2")).toMatchObject({
      [label]: "Bare",
      [note]: "Still there",
    });
  });
});
