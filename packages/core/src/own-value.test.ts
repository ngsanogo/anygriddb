import { describe, expect, it } from "vitest";
import { ownValue } from "./own-value.js";

describe("ownValue", () => {
  it("reads what the map holds under a name, whatever the name", () => {
    expect(ownValue({ constructor: "Lotus", seat: null }, "constructor")).toBe(
      "Lotus",
    );
    expect(ownValue({ seat: null }, "seat")).toBeNull();
  });

  it("answers nothing for a name it does not hold, or with no map", () => {
    for (const name of ["constructor", "__proto__", "toString", "seat"]) {
      expect(ownValue({}, name)).toBeUndefined();
      expect(ownValue(null, name)).toBeUndefined();
      expect(ownValue(undefined, name)).toBeUndefined();
    }
  });
});
