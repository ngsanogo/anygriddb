import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { firstSessionRead, tableNamed } from "./first-reads";
import { reads, type RouterOutputs } from "./trpc";

type First = RouterOutputs["firstPage"]["read"];
type Session = NonNullable<First["session"]>;

const TABLE = "0b0f6c1e-6f0a-4a57-9d55-0c1f5f1b2a3c";
const BASE = "5f0f6c1e-6f0a-4a57-9d55-0c1f5f1b2a3c";

// Answers as the server gives them: only what the test reads of each.
const ada = { id: "ada", displayName: "Ada" } as unknown as Session;
const bases = [{ id: BASE, tables: [{ id: TABLE }] }] as unknown as NonNullable<
  First["catalog"]
>;
const workspaces = [{ id: "w1" }] as unknown as NonNullable<
  First["workspaces"]
>;
const table = {
  id: TABLE,
  baseId: BASE,
  views: { views: [{ id: "grid" }] },
  collaborators: { users: [{ id: "ada" }] },
  circuit: { id: "plain" },
  dashboards: { dashboards: [{ id: "month" }] },
} as unknown as NonNullable<First["table"]>;

/** A first page's read of the session, with what it asked and kept. */
function page(first: First | Error, tableId?: string) {
  const cache = new QueryClient();
  const ask = vi.fn((_input: { tableId?: string }) =>
    first instanceof Error ? Promise.reject(first) : Promise.resolve(first),
  );
  const again = vi.fn(() => Promise.resolve(ada));
  const read = firstSessionRead({ api: reads, cache, ask, again, tableId });
  const kept = () => ({
    catalog: cache.getQueryData(reads.catalog.list.queryKey()),
    workspaces: cache.getQueryData(reads.catalog.workspaces.queryKey()),
    views: cache.getQueryData(reads.catalog.views.queryKey({ tableId: TABLE })),
    collaborators: cache.getQueryData(
      reads.catalog.collaborators.queryKey({ baseId: BASE }),
    ),
    circuit: cache.getQueryData(
      reads.catalog.getCircuit.queryKey({ tableId: TABLE }),
    ),
    dashboards: cache.getQueryData(
      reads.dashboards.list.queryKey({ baseId: BASE }),
    ),
  });
  return { cache, ask, again, read, kept };
}

const NOTHING = {
  catalog: undefined,
  workspaces: undefined,
  views: undefined,
  collaborators: undefined,
  circuit: undefined,
  dashboards: undefined,
};

describe("the table a first address names", () => {
  it("is its id", () => {
    expect(tableNamed({ baseId: BASE, tableId: TABLE })).toBe(TABLE);
  });

  it("is none where the address names no table, or what is no id", () => {
    expect(tableNamed({ baseId: BASE })).toBeUndefined();
    expect(tableNamed({ tableId: "entries" })).toBeUndefined();
  });
});

describe("a first page's read of the session", () => {
  it("is kept where the page reads the session", async () => {
    const first = page({ session: ada });
    expect(first.read.queryKey).toEqual(reads.session.current.queryKey());
    expect(await first.cache.query(first.read)).toBe(ada);
    expect(first.cache.getQueryData(reads.session.current.queryKey())).toBe(
      ada,
    );
    expect(first.ask).toHaveBeenCalledWith({});
  });

  it("keeps each part where the page's own read of it looks", async () => {
    const first = page(
      { session: ada, catalog: bases, workspaces, table },
      TABLE,
    );
    await first.cache.query(first.read);
    expect(first.ask).toHaveBeenCalledWith({ tableId: TABLE });
    expect(first.kept()).toEqual({
      catalog: bases,
      workspaces,
      views: table.views,
      collaborators: table.collaborators,
      circuit: table.circuit,
      dashboards: table.dashboards,
    });
  });

  it("keeps nothing the server left out", async () => {
    const signedOut = page({ session: null }, TABLE);
    expect(await signedOut.cache.query(signedOut.read)).toBeNull();
    expect(signedOut.kept()).toEqual(NOTHING);
    // A table that is not theirs: the bases, and nothing of it.
    const elsewhere = page({ session: ada, catalog: [] }, TABLE);
    await elsewhere.cache.query(elsewhere.read);
    expect(elsewhere.kept()).toEqual({ ...NOTHING, catalog: [] });
  });

  it("is the page's own read of the session once it has been asked", async () => {
    const first = page({ session: null, catalog: bases, table }, TABLE);
    await first.cache.query(first.read);
    first.cache.removeQueries();
    expect(await first.cache.query(first.read)).toBe(ada);
    expect(first.ask).toHaveBeenCalledTimes(1);
    expect(first.again).toHaveBeenCalledTimes(1);
    expect(first.kept()).toEqual(NOTHING);
  });

  it("is tried again as the page's own read when it failed", async () => {
    const first = page(new Error("offline"));
    await expect(
      first.cache.query({ ...first.read, retry: 0 }),
    ).rejects.toThrow("offline");
    expect(
      await first.cache.query({ ...first.read, retry: 1, retryDelay: 0 }),
    ).toBe(ada);
    expect(first.ask).toHaveBeenCalledTimes(1);
    expect(first.again).toHaveBeenCalledTimes(1);
  });
});
