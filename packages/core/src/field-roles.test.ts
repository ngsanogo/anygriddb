import { describe, expect, it } from "vitest";
import { canGroupBy, canSortBy, canStackBy, stackField } from "./field-roles";

function field(name: string, fieldType: string, controlPlane = false) {
  return { name, fieldType, controlPlane };
}

const name = field("name", "text");
const files = field("files", "attachment");
const stage = field("stage", "single_select");
const tags = field("tags", "multi_select");
// Kept in AnyGridDB beside a client's rows.
const keptNote = field("kept_note", "text", true);
const keptStage = field("kept_stage", "single_select", true);

describe("what a field can do for a view", () => {
  it("groups by nothing the table's engine cannot compare", () => {
    const links = { ...field("albums", "relation_one_to_many"), noGroup: true };
    expect(canSortBy(links)).toBe(true);
    expect(canGroupBy(links)).toBe(false);
    const blob = { ...field("blob", "text"), noCompare: true };
    expect(canSortBy(blob)).toBe(false);
    expect(canGroupBy(blob)).toBe(false);
  });

  it("sorts and groups rows, files apart, which make no group", () => {
    expect(canSortBy(name)).toBe(true);
    expect(canGroupBy(name)).toBe(true);
    expect(canSortBy(files)).toBe(true);
    expect(canGroupBy(files)).toBe(false);
  });

  it("neither sorts nor groups a client's rows when AnyGridDB keeps it", () => {
    expect(canSortBy(keptNote)).toBe(false);
    expect(canGroupBy(keptNote)).toBe(false);
  });

  it("stacks a kanban when it is a list of one option the rows can be grouped by", () => {
    expect(canStackBy(stage)).toBe(true);
    expect(canStackBy(field("state", "row_state"))).toBe(true);
    expect(canStackBy(tags)).toBe(false);
    expect(canStackBy(name)).toBe(false);
    expect(canStackBy(keptStage)).toBe(false);
  });
});

describe("stackField", () => {
  it("is the field the view names, or the first list that can stack", () => {
    const columns = [name, tags, stage];
    expect(stackField({ stackColumn: "tags" }, columns)).toBe(tags);
    expect(stackField({}, columns)).toBe(stage);
  });

  it("leaves a field that cannot group rows for the first that can stack them", () => {
    expect(stackField({ stackColumn: "kept_stage" }, [keptStage, stage])).toBe(
      stage,
    );
    // A field the table no longer has.
    expect(stackField({ stackColumn: "gone" }, [name, stage])).toBe(stage);
  });

  it("is nothing when no field can stack", () => {
    expect(stackField({}, [name, keptStage])).toBeUndefined();
    expect(
      stackField({ stackColumn: "kept_stage" }, [name, keptStage]),
    ).toBeUndefined();
  });
});
