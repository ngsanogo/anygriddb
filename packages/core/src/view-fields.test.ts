import { describe, expect, it } from "vitest";
import { inViewOrder } from "./view-fields";

const fields = ["notes", "title", "region", "total"].map((name) => ({ name }));
const ordered = (order?: string[], primary?: string) =>
  inViewOrder(fields, order, primary).map((field) => field.name);

describe("inViewOrder", () => {
  it("follows the view, then the table for what the view does not name", () => {
    expect(ordered(["total", "region"])).toEqual([
      "total",
      "region",
      "notes",
      "title",
    ]);
    expect(ordered()).toEqual(["notes", "title", "region", "total"]);
  });

  it("puts the primary first, wherever the view or the table has it", () => {
    expect(ordered(["total", "title"], "title")).toEqual([
      "title",
      "total",
      "notes",
      "region",
    ]);
    expect(ordered(undefined, "region")[0]).toBe("region");
  });

  it("gives nothing for a name that no field has", () => {
    expect(ordered(["gone", "total"], "gone too")).toEqual([
      "total",
      "notes",
      "title",
      "region",
    ]);
  });
});
