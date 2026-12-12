import { validateHeaderValue } from "node:http";
import { describe, expect, it } from "vitest";
import { headerValueSchema } from "./http-header";

const takes = (value: string) =>
  headerValueSchema(500).safeParse(value).success;
const sent = (value: string) => {
  try {
    validateHeaderValue("x-key", value);
    return true;
  } catch {
    return false;
  }
};

describe("a header's value", () => {
  it("takes what a call can carry and nothing else, character by character", () => {
    for (let code = 0; code <= 0x2_1ff; code += 1) {
      const value = `a${String.fromCodePoint(code)}b`;
      expect([code, takes(value)]).toEqual([code, sent(value)]);
    }
  });

  it("stops at the length given", () => {
    expect(takes("")).toBe(true);
    expect(takes("v".repeat(500))).toBe(true);
    expect(takes("v".repeat(501))).toBe(false);
  });
});
