import { describe, expect, it } from "vitest";
import { linkedTitles } from "./history-links";

const NOW = [
  { id: "a", label: "Opening" },
  { id: "c", label: "Closing" },
];

describe("linkedTitles", () => {
  it("writes the rows linked now by their titles, and counts the others", () => {
    expect(linkedTitles(["a", "b"], NOW, {})).toEqual({
      titles: ["Opening"],
      unnamed: 1,
    });
    expect(linkedTitles("c", NOW, {})).toEqual({
      titles: ["Closing"],
      unnamed: 0,
    });
    expect(linkedTitles(["b"], [], {})).toEqual({ titles: [], unnamed: 1 });
  });

  it("names a row no longer linked by the title its page brings", () => {
    const named = { a: "Opening, before", b: "Dinner" };
    expect(linkedTitles(["b", "a", "d"], NOW, named)).toEqual({
      titles: ["Dinner", "Opening"],
      unnamed: 1,
    });
    expect(linkedTitles("b", undefined, named)).toEqual({
      titles: ["Dinner"],
      unnamed: 0,
    });
    // An id is asked of the titles given, never of what any object has.
    expect(linkedTitles("constructor", [], {})).toEqual({
      titles: [],
      unnamed: 1,
    });
  });

  it("leaves a value that is not ids to the field's own writing", () => {
    expect(linkedTitles(null, NOW, {})).toBeUndefined();
    expect(linkedTitles([1, 2], NOW, {})).toBeUndefined();
    expect(
      linkedTitles([{ id: "a", label: "Opening" }], NOW, {}),
    ).toBeUndefined();
  });
});
