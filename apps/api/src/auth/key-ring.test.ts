import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mintKey, parseKeyRing } from "./key-ring.js";

const base64 = () => randomBytes(32).toString("base64");

describe("the keys an operator gives", () => {
  it("reads an identifier of up to 64 letters, digits, dots, dashes or underscores", () => {
    const longest = "a".repeat(64);
    const ring = parseKeyRing(
      ` 2026-12.k_1 : ${base64()} `,
      `${longest}:${base64()}`,
    );
    expect(ring.currentId).toBe("2026-12.k_1");
    expect([...ring.masters.keys()]).toEqual(["2026-12.k_1", longest]);
  });

  it("refuses an identifier that is empty, too long, or of other characters", () => {
    const given = [":", "a".repeat(65) + ":", "a b:", "clé:", "a/b:"];
    expect(
      given.map((prefix) => {
        try {
          parseKeyRing(`${prefix}${base64()}`);
          return "accepted";
        } catch (error) {
          return /identifier/.test(String(error)) ? "refused" : String(error);
        }
      }),
    ).toEqual(given.map(() => "refused"));
  });

  it("skips the blank places of the earlier keys", () => {
    const ring = parseKeyRing(`a:${base64()}`, ` , b:${base64()},  ,`);
    expect([...ring.masters.keys()]).toEqual(["a", "b"]);
  });

  it("mints a key it reads back, under an identifier it accepts", () => {
    const minted = mintKey("2026-12-09");
    const ring = parseKeyRing(minted);
    expect(ring.currentId).toBe("2026-12-09");
    expect(ring.masters.get("2026-12-09")).toHaveLength(32);
    expect(() => mintKey("not one")).toThrow(/identifier/);
    expect(() => mintKey("")).toThrow(/identifier/);
  });
});
