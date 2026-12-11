import { describe, expect, it } from "vitest";
import { jsonPathText, jsonSteps, parseJsonPath } from "./json-path";
import {
  parseServerVersion,
  POSTGRES,
  serverAtLeast,
  type SqlDialect,
} from "./dialect";

describe("parseJsonPath", () => {
  it("reads names, quoted names, and places, with or without $", () => {
    expect(parseJsonPath("$.a.b[0]")).toEqual([
      { key: "a" },
      { key: "b" },
      { index: 0 },
    ]);
    expect(parseJsonPath(".client.ville")).toEqual([
      { key: "client" },
      { key: "ville" },
    ]);
    expect(parseJsonPath('$["a b"][\'c"d\']."é"')).toEqual([
      { key: "a b" },
      { key: 'c"d' },
      { key: "é" },
    ]);
    expect(parseJsonPath("$")).toEqual([]);
  });

  it("refuses what the four engines would not read alike", () => {
    for (const path of [
      "a.b",
      "$.a.",
      "$[-1]",
      "$.a[*]",
      "$..a",
      '$["a"',
      "$.a b",
      `$${".a".repeat(33)}`,
    ]) {
      expect(() => parseJsonPath(path), path).toThrow("Invalid arguments");
    }
  });

  it("writes names quoted as JSON strings", () => {
    const steps = parseJsonPath('$["say \\"hi\\""][2]');
    expect(jsonSteps(steps)).toBe('."say \\"hi\\""[2]');
    expect(jsonPathText(steps)).toBe('$."say \\"hi\\""[2]');
  });
});

describe("a JSON path, at its edges", () => {
  const refused = (path: string) => () => parseJsonPath(path);

  it("refuses a path naming JSON_EXTRACT, an empty one first", () => {
    for (const path of [
      "",
      "   ",
      "a",
      "$x",
      '$x"a"]',
      "$[xyx]",
      "$.1a",
      "$.-.b",
    ]) {
      expect(refused(path), JSON.stringify(path)).toThrow(
        expect.objectContaining({
          code: "invalid_arguments",
          detail: "json_extract",
        }),
      );
    }
  });

  it("reads a path written with spaces around it, or from a place without $", () => {
    expect(parseJsonPath("  $.a  ")).toEqual([{ key: "a" }]);
    expect(parseJsonPath("[3].a")).toEqual([{ index: 3 }, { key: "a" }]);
  });

  it("reads a quoted name after a point, then what follows it", () => {
    expect(parseJsonPath('$."a b".c')).toEqual([{ key: "a b" }, { key: "c" }]);
  });

  it("reads a place of 1 to 7 digits", () => {
    expect(parseJsonPath("$[12]")).toEqual([{ index: 12 }]);
    expect(parseJsonPath("$[9999999]")).toEqual([{ index: 9_999_999 }]);
    expect(refused("$[12345678]")).toThrow("Invalid arguments");
  });

  it("reads a path of 1,000 characters and not one more", () => {
    expect(parseJsonPath(`$.${"a".repeat(998)}`)).toEqual([
      { key: "a".repeat(998) },
    ]);
    expect(refused(`$.${"a".repeat(999)}`)).toThrow("Invalid arguments");
    expect(parseJsonPath(` $.${"a".repeat(998)} `)).toHaveLength(1);
  });
});

describe("server versions", () => {
  it("reads each engine's version text", () => {
    expect(parseServerVersion("16.4 (Debian 16.4-1.pgdg120+1)")).toEqual([
      16, 4,
    ]);
    expect(parseServerVersion("11.4.4-MariaDB-ubu2404")).toEqual([11, 4, 4]);
    expect(parseServerVersion("16.0.4135.4")).toEqual([16, 0, 4135]);
    expect(parseServerVersion("")).toBeUndefined();
    expect(parseServerVersion(null)).toBeUndefined();
  });

  it("compares part by part, an unknown version passing", () => {
    const at = (version?: number[]): SqlDialect =>
      version ? { ...POSTGRES, version } : POSTGRES;
    expect(serverAtLeast(at([16, 4]), [16])).toBe(true);
    expect(serverAtLeast(at([15, 9]), [16])).toBe(false);
    expect(serverAtLeast(at([8, 0, 13]), [8, 0, 14])).toBe(false);
    expect(serverAtLeast(at([8, 4]), [8, 0, 14])).toBe(true);
    expect(serverAtLeast(at(), [99])).toBe(true);
  });
});
