import { describe, expect, it, vi } from "vitest";
import {
  rememberSearch,
  visitSearch,
  type SearchMemory,
} from "./remembered-search";

function memory(): SearchMemory & { dump(): Record<string, string> } {
  const kept = new Map<string, string>();
  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => {
      kept.set(key, value);
    },
    removeItem: (key) => {
      kept.delete(key);
    },
    dump: () => Object.fromEntries(kept),
  };
}

const parse = (value: unknown) => {
  const row = value as { level?: string };
  return row.level === "warn" || row.level === "error" || row.level === "info"
    ? { level: row.level }
    : {};
};

describe("a page's remembered address", () => {
  it("keeps a choice and drops a value it does not know", () => {
    const store = memory();
    const remembered = rememberSearch("tableurdb.admin.logs", parse, store);
    remembered.write({ level: "error" });
    expect(remembered.read()).toEqual({ level: "error" });
    store.setItem("tableurdb.admin.logs", '{"level":"sideways"}');
    expect(remembered.read()).toEqual({});
    remembered.write({});
    expect(store.dump()).toEqual({});
  });

  type Logs = { level?: string };

  it("lets an address with parameters win, and remembers it", () => {
    const stored = vi.fn((): Logs => ({ level: "warn" }));
    expect(visitSearch({ level: "error" }, null, stored)).toEqual({
      search: { level: "error" },
      remember: { level: "error" },
      navigate: null,
      synced: '{"level":"error"}',
    });
    expect(visitSearch({ level: "info" }, "{}", stored)).toMatchObject({
      search: { level: "info" },
      remember: { level: "info" },
    });
    expect(stored).not.toHaveBeenCalled();
  });

  it("opens a bare address on what the tab chose last, and shows it in the address", () => {
    expect(visitSearch<Logs>({}, null, () => ({ level: "warn" }))).toEqual({
      search: { level: "warn" },
      remember: null,
      navigate: { level: "warn" },
      synced: '{"level":"warn"}',
    });
    expect(visitSearch({}, null, () => ({}))).toEqual({
      search: {},
      remember: null,
      navigate: null,
      synced: "{}",
    });
  });

  it("forgets the choice once the reader cleared the filters", () => {
    const stored = vi.fn((): Logs => ({ level: "warn" }));
    expect(visitSearch({}, '{"level":"warn"}', stored)).toEqual({
      search: {},
      remember: {},
      navigate: null,
      synced: "{}",
    });
    expect(stored).not.toHaveBeenCalled();
    // Remembering nothing clears the tab's memory.
    const store = memory();
    const remembered = rememberSearch("tableurdb.admin.logs", parse, store);
    remembered.write({ level: "warn" });
    remembered.write({});
    expect(store.dump()).toEqual({});
  });

  it("reads nothing from a memory that holds no choice, or no address", () => {
    const store = memory();
    const remembered = rememberSearch("tableurdb.admin.logs", parse, store);
    expect(remembered.read()).toEqual({});
    store.setItem("tableurdb.admin.logs", "not json");
    expect(remembered.read()).toEqual({});
    store.setItem("tableurdb.admin.logs", "");
    expect(remembered.read()).toEqual({});
  });

  it("ignores a store that throws", () => {
    const broken: SearchMemory = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    const remembered = rememberSearch("tableurdb.admin.logs", parse, broken);
    expect(remembered.read()).toEqual({});
    expect(() => remembered.write({ level: "warn" })).not.toThrow();
  });
});
