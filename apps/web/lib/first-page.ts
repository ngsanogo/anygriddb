/**
 * Starts what a first page needs beside its words, which the entry asks
 * for first: who asks, with what a page behind a session lists before
 * anything else (`first-reads.ts`), and the code of each of its routes.
 * Asked one after the other, each was a round trip to the server before
 * the page asked for anything of its own.
 *
 * The reads leave first, in one request: a browser sends this server six
 * files at a time, and the code is some twenty. Nothing is awaited or
 * told here: the router asks for the code again when it loads the route,
 * and the page for its reads, each from what is already on its way, and
 * each tells its own failure.
 */
export function startFirstPage<Route>(page: {
  /** The routes the address matches, from the root down. */
  routes: readonly Route[];
  /** The route every page behind a session is drawn in. */
  sessionRoute: Route;
  code: (route: Route) => Promise<unknown> | undefined;
  instance: () => Promise<unknown>;
  /** Who asks, and what such a page lists first. */
  session: () => Promise<unknown>;
  /** Runs what it is given once the reads asked so far have left. */
  onceSent: (run: () => void) => void;
}): void {
  const leftToThePage = () => undefined;
  page.instance().catch(leftToThePage);
  // A public page asks nothing about a session.
  if (page.routes.includes(page.sessionRoute)) {
    page.session().catch(leftToThePage);
  }
  page.onceSent(() => {
    for (const route of page.routes) {
      page.code(route)?.catch(leftToThePage);
    }
  });
}
