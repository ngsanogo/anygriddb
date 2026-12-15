import { describe, expect, it } from "vitest";
import type { EngineCatalog } from "@anygriddb/core";
import { statusHidden } from "./operations.js";

function engine(hidden?: (name: string) => boolean): EngineCatalog {
  return {
    table: {
      id: "t",
      columns: [
        { name: "state", fieldType: "row_state" },
        { name: "title", fieldType: "text" },
      ],
    },
    access: hidden
      ? {
          hidden: (_table: string, name: string) => hidden(name),
        }
      : undefined,
  } as unknown as EngineCatalog;
}

describe("a refused step and a hidden status", () => {
  it("says nothing when the status is hidden", () => {
    expect(statusHidden(engine((name) => name === "ag_status"))).toBe(true);
    expect(statusHidden(engine((name) => name === "state"))).toBe(true);
  });

  it("keeps the state when the reader sees it", () => {
    expect(statusHidden(engine((name) => name === "title"))).toBe(false);
    expect(statusHidden(engine())).toBe(false);
  });
});
