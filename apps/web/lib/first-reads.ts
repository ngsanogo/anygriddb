import { firstPageInputSchema } from "@anygriddb/core";
import type { QueryClient } from "@tanstack/react-query";
import { sessionRead } from "./session";
import type { reads, RouterOutputs } from "./trpc";

type First = RouterOutputs["firstPage"]["read"];
type Session = RouterOutputs["session"]["current"];
type Api = Pick<typeof reads, "session" | "catalog" | "dashboards">;

/** The table a first address names, when what it names can be one's id. */
export function tableNamed(params: Record<string, string>): string | undefined {
  const named = firstPageInputSchema.safeParse({ tableId: params.tableId });
  return named.success ? named.data.tableId : undefined;
}

/**
 * Keeps each part of a first page's read where the page's own read of it
 * looks: the page finds it answered, and asks for nothing. What the
 * server left out (the bases before a second factor, a table that is not
 * theirs) is left to the page.
 */
function keepFirstReads(
  api: Api,
  cache: Pick<QueryClient, "setQueryData">,
  first: First,
): void {
  // Left out, it is `undefined`, which the cache does not keep.
  cache.setQueryData(api.catalog.list.queryKey(), first.catalog);
  cache.setQueryData(api.catalog.workspaces.queryKey(), first.workspaces);
  const table = first.table;
  if (!table) return;
  const { id: tableId, baseId } = table;
  cache.setQueryData(api.catalog.views.queryKey({ tableId }), table.views);
  cache.setQueryData(
    api.catalog.collaborators.queryKey({ baseId }),
    table.collaborators,
  );
  cache.setQueryData(
    api.catalog.getCircuit.queryKey({ tableId }),
    table.circuit,
  );
  cache.setQueryData(
    api.dashboards.list.queryKey({ baseId }),
    table.dashboards,
  );
}

/**
 * Who asks, as a first page reads it: with what the page lists first, in
 * one answer (`firstPage.read`). Asked one after the other, the session,
 * the bases and a table's first reads were three round trips before the
 * table's rows were asked for. The server answers only as far as who asks
 * may read, so nothing here is asked that it would refuse.
 *
 * The first time only: read again, after a failure or later, the session
 * is the page's own read of it, and the lists are the page's to ask.
 */
export function firstSessionRead(page: {
  api: Api;
  cache: Pick<QueryClient, "setQueryData">;
  ask: (input: { tableId?: string }) => Promise<First>;
  again: () => Promise<Session>;
  /** The table the address names, if any. */
  tableId: string | undefined;
}) {
  let asked = false;
  return {
    ...sessionRead(page.api),
    queryFn: async (): Promise<Session> => {
      if (asked) return page.again();
      asked = true;
      const first = await page.ask(
        page.tableId === undefined ? {} : { tableId: page.tableId },
      );
      keepFirstReads(page.api, page.cache, first);
      return first.session;
    },
  };
}
