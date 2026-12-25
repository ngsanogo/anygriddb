import { describe, expect, it } from "vitest";
import { claimValues, signOnClaimSchema } from "./sign-on-claims";

describe("signOnClaimSchema", () => {
  it("takes a short name and a provider's URI", () => {
    for (const name of [
      "department",
      "https://example.org/claims/ward",
      "urn:oid:2.5.4.11",
      "x".repeat(200),
    ]) {
      expect(signOnClaimSchema.safeParse(name).success).toBe(true);
    }
  });

  it("refuses an empty name, a space, a control character, a long one", () => {
    for (const name of [
      "",
      "two words",
      "ward\n",
      "sérvice",
      "x".repeat(201),
    ]) {
      expect(signOnClaimSchema.safeParse(name).success).toBe(false);
    }
  });
});

describe("claimValues", () => {
  it("reads a text, a number, and a list of them", () => {
    expect(claimValues(" North ")).toEqual(["North"]);
    expect(claimValues(42)).toEqual(["42"]);
    expect(claimValues(["North", "South", 7])).toEqual(["North", "South", "7"]);
  });

  it("keeps each value once, in the provider's order", () => {
    expect(claimValues(["South", "North", "South", " North "])).toEqual([
      "South",
      "North",
    ]);
  });

  it("reads nothing from what is no text", () => {
    for (const said of [
      undefined,
      null,
      true,
      "",
      "   ",
      { ward: "North" },
      Number.NaN,
      [["North"]],
      [null, {}, false],
    ]) {
      expect(claimValues(said)).toEqual([]);
    }
  });

  it("leaves out a value too long to keep, never its beginning", () => {
    expect(claimValues(["x".repeat(201), "North"])).toEqual(["North"]);
    expect(claimValues("x".repeat(200))).toEqual(["x".repeat(200)]);
  });

  it("stops at what an account holds", () => {
    const many = Array.from({ length: 25 }, (_, index) => `ward-${index}`);
    expect(claimValues(many)).toEqual(many.slice(0, 20));
    // Twenty of the longest are what an account's values hold together.
    const long = Array.from({ length: 21 }, (_, index) =>
      `${index}`.padStart(2, "0").padEnd(200, "x"),
    );
    expect(claimValues(long)).toEqual(long.slice(0, 20));
    expect(claimValues(long).join("")).toHaveLength(4_000);
  });
});
