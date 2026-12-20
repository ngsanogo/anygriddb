/**
 * A view's fields leave it in the order the app shows them, through the
 * real router on a migrated database: on paper, through a public link and
 * in a public form. What the view hides stays hidden, the primary field
 * included.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { baseWorld, type BaseWorld } from "./base-world.test-helpers.js";

describe("the order of a view's fields", () => {
  let world: BaseWorld;
  let tableId = "";

  const viewOf = async (
    viewType: "grid" | "form",
    patch: Record<string, unknown>,
  ) => {
    const { catalog } = world.owner.call();
    const { id } = await catalog.createView({
      tableId,
      name: viewType,
      viewType,
    });
    await catalog.updateView({ viewId: id, patch });
    return id;
  };
  /** What a stranger is given of a view by its link. */
  const shared = async (viewId: string) => {
    const { token } = await world.owner.call().catalog.createShare({ viewId });
    const opened = await world.viewer.call().share.open({ token });
    if (opened.locked) throw new Error("locked");
    return opened.columns.map((column) => column.name);
  };
  const printed = async (viewId: string) =>
    (await world.owner.call().rows.print({ tableId, viewId })).fields;

  beforeAll(async () => {
    world = await baseWorld("view_field_order", "Trips");
    tableId = (
      await world.owner.call().catalog.createTable({
        baseId: world.baseId,
        name: "Trips",
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "city", label: "City", fieldType: "text" },
          { name: "reason", label: "Reason", fieldType: "text" },
        ],
      })
    ).id;
    await world.owner
      .call()
      .rows.insert({ tableId, values: { title: "Fair", city: "Lyon" } });
  }, 120_000);

  afterAll(async () => {
    await world.close();
  });

  it("is the view's own on paper and through its link, the primary first", async () => {
    const viewId = await viewOf("grid", {
      fieldOrder: ["reason", "title", "city"],
      hiddenFields: ["notes", "status"],
    });
    expect(await printed(viewId)).toEqual(["title", "reason", "city"]);
    expect(await shared(viewId)).toEqual(["title", "reason", "city"]);
  });

  it("is the form's own in a public form", async () => {
    const viewId = await viewOf("form", {
      form: {
        fields: [{ column: "reason" }, { column: "title" }, { column: "city" }],
      },
    });
    expect(await shared(viewId)).toEqual(["reason", "title", "city"]);
  });

  it("follows another primary field, and gives none that the view hides", async () => {
    const shows = await viewOf("grid", { hiddenFields: ["notes", "status"] });
    const hides = await viewOf("grid", {
      hiddenFields: ["notes", "status", "reason"],
    });
    await world.owner
      .call()
      .catalog.setPrimaryColumn({ tableId, name: "reason" });
    expect(await printed(shows)).toEqual(["reason", "title", "city"]);
    expect(await shared(shows)).toEqual(["reason", "title", "city"]);
    expect(await printed(hides)).toEqual(["title", "city"]);
    expect(await shared(hides)).toEqual(["title", "city"]);
  });
});
