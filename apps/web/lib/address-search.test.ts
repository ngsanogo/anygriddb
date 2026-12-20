import { describe, expect, it } from "vitest";
import {
  addressText,
  parseSearch,
  rowLink,
  stringifySearch,
} from "./address-search";

const valuesOf = (search: string): Record<string, unknown> =>
  parseSearch(search);

/** Texts an address may carry, each one that reads as something else. */
const TEXTS = [
  "7",
  "-5",
  "007",
  "1.10",
  "1e5",
  "1e21",
  "-0",
  "9007199254740993",
  "true",
  "null",
  '["AB-1",2]',
  '[ "AB-1", 2 ]',
  '{"to":"/orders","n":1.0}',
  '"quoted"',
  "a&b#c+d e/é",
  "",
  " 7",
  "constructor",
];

describe("the values of an address", () => {
  it.each(TEXTS)("keeps %j as others wrote it", (text) => {
    const search = `?row=${encodeURIComponent(text)}`;
    expect(addressText.parse(valuesOf(search).row)).toBe(text);
  });

  it.each(TEXTS)("reads %j back from what the app wrote", (text) => {
    const { row } = valuesOf(stringifySearch({ row: text }));
    expect(row).toBe(text);
  });

  it("reads back the numbers, the yes and no and the lists the app writes", () => {
    const search = { step: 2, runs: true, kinds: ["a", "1"], none: undefined };
    expect(parseSearch(stringifySearch(search))).toEqual({
      step: 2,
      runs: true,
      kinds: ["a", "1"],
    });
  });

  it("reads the texts quoted in the addresses kept from before", () => {
    for (const text of ["7", "1.10", "1e5", "true", '[ "AB-1", 2 ]']) {
      const search = `?row=${encodeURIComponent(JSON.stringify(text))}`;
      expect(valuesOf(search).row).toBe(text);
    }
  });

  it("leaves a value that is not there out", () => {
    expect(addressText.parse(valuesOf("?step=2").row)).toBeUndefined();
  });
});

describe("rowLink", () => {
  it("carries a key whole, whatever its characters", () => {
    const page = { origin: "https://grid.example.org", pathname: "/b/1/t/2" };
    for (const key of TEXTS) {
      const link = new URL(rowLink(page, key));
      expect(link.pathname).toBe("/b/1/t/2");
      expect(addressText.parse(valuesOf(link.search).row)).toBe(key);
    }
  });
});
