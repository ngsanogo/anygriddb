import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { keyRing } from "../auth/key-ring.js";
import {
  openNextPage,
  readNextPage,
  sealNextPage,
  writeNextPage,
} from "./next-page.js";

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

  it("opens only the text this instance gave", () => {
    const keys = keyRing(randomBytes(32));
    const page = { given: 12, after: "1024.5:87" };
    const text = sealNextPage(keys, page);
    expect(openNextPage(keys, text)).toEqual(page);
    const mac = text.slice(text.lastIndexOf(".") + 1);
    const changed = `${writeNextPage({ given: 999_999_999_999, after: page.after })}.${mac}`;
    const refused = {
      code: "invalid_query",
      detail: "after",
    };
    expect(() => openNextPage(keys, changed)).toThrow(
      expect.objectContaining(refused),
    );
    expect(() => openNextPage(keys, writeNextPage(page))).toThrow(
      expect.objectContaining(refused),
    );
    expect(() => openNextPage(keyRing(randomBytes(32)), text)).toThrow(
      expect.objectContaining(refused),
    );
  });
});
