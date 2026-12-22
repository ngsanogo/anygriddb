/**
 * What a first page reads before anything of its own, in one answer: who
 * asks, the bases shared with them, their workspaces, and, when its address names a table
 * they hold, that table's views, its base's people, its circuit and its
 * base's dashboards. Asked one after the other, each waited for the answer
 * before it: three round trips before a table's first row was asked for.
 *
 * Each part is the page's own read, asked here as the page asks it, under
 * its own guard: nothing is read that the page would not then read itself.
 * The server goes on only as far as each answer allows, so nothing is
 * asked that would be refused: no catalog before a second factor the
 * policy asks for, nothing about a table the catalog does not hold. A
 * part that fails fails the whole answer: the page then asks each of its
 * reads itself, and each tells its own failure.
 */
import { firstPageInputSchema, mayRead } from "@tableurdb/core";
import { sessionRouter } from "./auth-router.js";
import { catalogRouter } from "./catalog-router.js";
import { dashboardsRouter } from "./dashboards-router.js";
import { asking, t } from "./init.js";

const pageReads = t.createCallerFactory(
  t.router({
    session: sessionRouter,
    catalog: catalogRouter,
    dashboards: dashboardsRouter,
  }),
);

type Reads = ReturnType<typeof pageReads>;
type Answer<Read extends (...input: never[]) => unknown> = Awaited<
  ReturnType<Read>
>;

/** A first page's answer: each part as the page's own read gives it. */
type FirstPage = {
  session: Answer<Reads["session"]["current"]>;
  /** Left out before a second factor the policy asks for. */
  catalog?: Answer<Reads["catalog"]["list"]>;
  /** Left out with the catalog. */
  workspaces?: Answer<Reads["catalog"]["workspaces"]>;
  /** Left out unless the address names a table the catalog holds. */
  table?: {
    id: string;
    baseId: string;
    views: Answer<Reads["catalog"]["views"]>;
    collaborators: Answer<Reads["catalog"]["collaborators"]>;
    circuit: Answer<Reads["catalog"]["getCircuit"]>;
    dashboards: Answer<Reads["dashboards"]["list"]>;
  };
};

export const firstPageRouter = t.router({
  read: asking({ exception: "signIn" })
    .input(firstPageInputSchema)
    .query(async ({ ctx, input }): Promise<FirstPage> => {
      const ask = pageReads(ctx);
      const session = await ask.session.current();
      if (!mayRead(session)) return { session };
      const [catalog, workspaces] = await Promise.all([
        ask.catalog.list(),
        ask.catalog.workspaces(),
      ]);
      const { tableId } = input;
      const base =
        tableId === undefined
          ? undefined
          : catalog.find((one) =>
              one.tables.some((table) => table.id === tableId),
            );
      if (!base || tableId === undefined) {
        return { session, catalog, workspaces };
      }
      const [views, collaborators, circuit, dashboards] = await Promise.all([
        ask.catalog.views({ tableId }),
        ask.catalog.collaborators({ baseId: base.id }),
        ask.catalog.getCircuit({ tableId }),
        ask.dashboards.list({ baseId: base.id }),
      ]);
      return {
        session,
        catalog,
        workspaces,
        table: {
          id: tableId,
          baseId: base.id,
          views,
          collaborators,
          circuit,
          dashboards,
        },
      };
    }),
});
