import type { QueryClient, UseQueryResult } from "@tanstack/react-query";
import { refusedAs, unreached } from "./errors";

/**
 * Asks again every read on screen that failed. A database or a network
 * that went away fails a page's reads all at once, and parts of the page
 * drawn by components of their own each hold one: trying again brings the
 * page back whole, not only the read that drew the message. A read no
 * screen shows is left until one does. `which` keeps to the failures it
 * accepts.
 */
export function retryFailedReads(
  queryClient: QueryClient,
  which: (error: unknown) => boolean = () => true,
): Promise<void> {
  return queryClient.refetchQueries({
    type: "active",
    predicate: (query) =>
      query.state.status === "error" && which(query.state.error),
  });
}

/**
 * Whether a read leaves nothing to show but its failure: it never
 * answered, or it failed for a reason of its own, and what it had may be
 * there no longer, or no longer this reader's. Read again in vain while
 * the server is away or in maintenance, it keeps what it had: the line
 * above the page says so already.
 */
export function unreadable<Read extends UseQueryResult<unknown, unknown>>(
  read: Read,
): read is Extract<Read, { isLoadingError: true }> {
  if (!read.isError) return false;
  return (
    read.data === undefined ||
    !(unreached(read.error) || refusedAs(read.error, "instance_maintenance"))
  );
}
