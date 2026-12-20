import { describe, expect, it } from "vitest";
import { importKeyed } from "./import-request.js";

describe("importKeyed (ADR 0149)", () => {
  const mapping = [
    { source: 0, column: "title" },
    { source: 1, create: { label: "Code", fieldType: "text" as const } },
  ];

  it("finds rows by a key the mapping writes, to a field or one it makes", () => {
    expect(importKeyed(mapping, 0)).toBe(true);
    expect(importKeyed(mapping, 1)).toBe(true);
  });

  it("only adds rows when no key is given, or one the mapping leaves out", () => {
    expect(importKeyed(mapping, undefined)).toBe(false);
    expect(importKeyed(mapping, 2)).toBe(false);
  });
});
