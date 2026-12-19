import { describe, expect, it } from "vitest";
import { shownFormat } from "./share-format.js";

describe("a style sent on a public link", () => {
  it("keeps only the fields the link shows", () => {
    expect(
      shownFormat(
        {
          tension: { fill: "red", bold: true },
          salary: { fill: "yellow" },
        },
        ["tension"],
      ),
    ).toEqual({ tension: { fill: "red", bold: true } });
  });

  it("gives nothing when no shown field is painted", () => {
    expect(
      shownFormat({ salary: { fill: "yellow" } }, ["tension"]),
    ).toBeUndefined();
  });
});
