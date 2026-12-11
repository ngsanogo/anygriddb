import type { QueryClient } from "@tanstack/react-query";

/**
 * Asks again every read on screen that failed. A database or a network
 * that went away fails a page's reads all at once, and parts of the page
 * drawn by components of their own each hold one: trying again brings the
 * page back whole, not only the read that drew the message. A read no
 * screen shows is left until one does.
 */
export function retryFailedReads(queryClient: QueryClient): Promise<void> {
  return queryClient.refetchQueries({
    type: "active",
    predicate: (query) => query.state.status === "error",
  });
}
