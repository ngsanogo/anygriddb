/**
 * Links written with the rest of a row's cells, as the grid's gestures do:
 * a range emptied, filled or pasted, and a row copied with its links.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { baseWorld, type BaseWorld } from "./base-world.test-helpers.js";
import { errorCode } from "./caller.test-helpers.js";

describe("links among the cells a change writes", () => {
  let world: BaseWorld;
  let people = "";
  let orders = "";
  let ids: string[] = [];
  let tags: string[] = [];

  const call = () => world.owner.call();
  const read = async () =>
    (await call().rows.read({ tableId: orders, limit: 1000 })).rows;
  const held = (row: Record<string, unknown> | undefined, field: string) =>
    ((row?.[field] ?? []) as Array<{ id: string }>).map((item) => item.id);

  beforeAll(async () => {
    world = await baseWorld("link_cells", "Shop");
    const table = async (name: string) =>
      (
        await call().catalog.createTable({
          baseId: world.baseId,
          name,
          columns: [{ name: "title", label: "Title", fieldType: "text" }],
        })
      ).id;
    people = await table("People");
    orders = await table("Orders");
    await call().catalog.addRelation({
      tableId: orders,
      name: "client",
      label: "Client",
      kind: "one_to_many",
      targetTableId: people,
    });
    await call().catalog.addRelation({
      tableId: orders,
      name: "seen",
      label: "Seen by",
      kind: "many_to_many",
      targetTableId: people,
    });
    tags = (
      await call().rows.insertMany({
        tableId: people,
        rows: Array.from({ length: 150 }, (_, n) => ({ title: `P${n}` })),
      })
    ).ids;
    ids = (
      await call().rows.insertMany({
        tableId: orders,
        rows: ["A", "B", "C"].map((title) => ({ title })),
      })
    ).ids;
  }, 120_000);

  afterAll(async () => {
    await world.close();
  });

  it("writes them with the other cells, and empties them", async () => {
    const [ada = "", bob = ""] = tags;
    await call().rows.updateMany({
      tableId: orders,
      updates: ids.map((rowId) => ({
        rowId,
        values: { title: "Filled", client: [ada], seen: [ada, bob] },
        expected: {},
      })),
    });
    for (const row of await read()) {
      expect(row.title).toBe("Filled");
      expect(held(row, "client")).toEqual([ada]);
      expect(held(row, "seen").sort()).toEqual([ada, bob].sort());
    }
    await call().rows.updateMany({
      tableId: orders,
      updates: ids.map((rowId) => ({
        rowId,
        values: { client: [], seen: [] },
        expected: {},
      })),
    });
    for (const row of await read()) {
      expect(row.title).toBe("Filled");
      expect([held(row, "client"), held(row, "seen")]).toEqual([[], []]);
    }
  });

  it("copies a row with more links than a list has options", async () => {
    const { ids: copies } = await call().rows.insertMany({
      tableId: orders,
      rows: [{ title: "Copy", seen: tags }],
    });
    const copy = (await read()).find((row) => row.id === copies[0]);
    expect(held(copy, "seen")).toHaveLength(150);
  });

  it("refuses two rows for a link of one, a row that is not there, and a list of options that long", async () => {
    const [rowId = ""] = ids;
    const [ada = "", bob = ""] = tags;
    const write = (values: Record<string, string[]>) =>
      errorCode(
        call().rows.updateMany({
          tableId: orders,
          updates: [{ rowId, values }],
        }),
      );
    expect(await write({ client: [ada, bob] })).toBe("invalid_link_count");
    expect(await write({ seen: [world.baseId] })).toBe("unknown_row");
    expect(await write({ title: tags })).toBe("invalid_cell");
  });
});
