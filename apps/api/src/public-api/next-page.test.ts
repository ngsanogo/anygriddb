import { describe, expect, it } from "vitest";
import { readNextPage, writeNextPage } from "./next-page.js";

describe("where a list goes on from", () => {
  it("is read as it was written", () => {
    for (const place of [
      { given: 1000 },
      { given: 12, after: "1024.5:87" },
      { given: 3, after: "clé:à\nrallonge 🗝" },
      { given: 3, after: "x".repeat(1000) },
    ]) {
      const text = writeNextPage(place);
      expect(text).toMatch(/^[\w-]+$/);
      expect(readNextPage(text)).toEqual(place);
    }
  });

  it("refuses what no page gave", () => {
    const coded = (text: string) => Buffer.from(text).toString("base64url");
    for (const text of [
      "1000",
      "not a place",
      coded(""),
      coded("-5"),
      coded("5:"),
      coded("5:a\0b"),
      coded(`5:${"x".repeat(1001)}`),
      `${coded("1000")}=`,
      `${coded("1000")}\n`,
    ]) {
      expect(() => readNextPage(text), text).toThrow(
        expect.objectContaining({ code: "invalid_query", detail: "after" }),
      );
    }
  });
});
