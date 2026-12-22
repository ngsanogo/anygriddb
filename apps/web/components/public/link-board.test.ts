import { describe, expect, it } from "vitest";
import { boardCardFields, boardStacks } from "./link-board";

const options = [
  { name: "Idea", color: "blue" },
  { name: "Doing" },
  { name: "Done", color: "green" },
];

describe("the stacks a link's board shows", () => {
  it("are the field's options in their order, each with its rows' count", () => {
    expect(
      boardStacks(
        options,
        [
          { value: "Done", count: 1 },
          { value: "Idea", count: 2 },
        ],
        false,
      ),
    ).toEqual([
      { id: "Idea", label: "Idea", color: "blue", count: 2 },
      { id: "Doing", label: "Doing", count: 0 },
      { id: "Done", label: "Done", color: "green", count: 1 },
    ]);
  });

  it("show the rows of no value first, and only while there are some", () => {
    const stacks = boardStacks(options, [{ value: "", count: 3 }], false);
    expect(stacks[0]).toEqual({ id: "", label: "", count: 3 });
    expect(stacks).toHaveLength(4);
    expect(
      boardStacks(options, [{ value: "", count: 0 }], false).map(
        (stack) => stack.id,
      ),
    ).toEqual(["Idea", "Doing", "Done"]);
  });

  it("leave out the empty ones when the view hides them", () => {
    expect(
      boardStacks(options, [{ value: "Doing", count: 4 }], true).map(
        (stack) => stack.id,
      ),
    ).toEqual(["Doing"]);
    expect(boardStacks(options, [], true)).toEqual([]);
  });

  it("keep a value no longer among the options, after them", () => {
    expect(boardStacks(options, [{ value: "Parked", count: 1 }], true)).toEqual(
      [{ id: "Parked", label: "Parked", count: 1 }],
    );
    expect(
      boardStacks(options, [{ value: "Parked", count: 1 }], false).map(
        (stack) => stack.id,
      ),
    ).toEqual(["Idea", "Doing", "Done", "Parked"]);
  });
});

describe("the fields a card of a link's board shows", () => {
  const title = { name: "title" };
  const stage = { name: "stage" };
  const columns = [
    title,
    stage,
    { name: "owner" },
    { name: "due" },
    { name: "size" },
    { name: "notes" },
    { name: "site" },
  ];

  it("are the first the link shows, without the name's and the stack's", () => {
    expect(
      boardCardFields(columns, { title, stack: "stage", named: undefined }).map(
        (column) => column.name,
      ),
    ).toEqual(["owner", "due", "size", "notes"]);
    // A view that names none says the same as one that says nothing.
    expect(
      boardCardFields(columns, { title, stack: "stage", named: [] }),
    ).toHaveLength(4);
  });

  it("are those the view names, in its order, the stack's own if it names it", () => {
    expect(
      boardCardFields(columns, {
        title,
        stack: "stage",
        named: ["site", "stage", "owner"],
      }).map((column) => column.name),
    ).toEqual(["site", "stage", "owner"]);
  });

  it("never the name's own field, nor a field the link does not show", () => {
    expect(
      boardCardFields(columns, {
        title,
        stack: "stage",
        named: ["title", "salary", "due"],
      }).map((column) => column.name),
    ).toEqual(["due"]);
    expect(
      boardCardFields(columns, {
        title: undefined,
        stack: "stage",
        named: undefined,
      })[0],
    ).toBe(title);
  });
});
