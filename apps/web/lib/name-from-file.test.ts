import { labelSchema, NAME_CHARS } from "@tableurdb/core";
import { describe, expect, it } from "vitest";
import { nameFromFile } from "./name-from-file";

describe("the name a file offers", () => {
  it("is the file's own, without its extension", () => {
    expect(nameFromFile("Stock 2026.xlsx")).toBe("Stock 2026");
    expect(nameFromFile("report.final.csv")).toBe("report.final");
    expect(nameFromFile("notes")).toBe("notes");
  });

  it("is never longer than the server keeps a name", () => {
    const long = `${"a".repeat(NAME_CHARS + 40)}.csv`;
    expect(nameFromFile(long)).toHaveLength(NAME_CHARS);
    expect(labelSchema.safeParse(nameFromFile(long)).success).toBe(true);
    // One character more is what the server refuses.
    expect(labelSchema.safeParse(`${nameFromFile(long)}a`).success).toBe(false);
  });
});
