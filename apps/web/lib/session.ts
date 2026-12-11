import { mayRead } from "@anygriddb/core";
import { useQuery } from "@tanstack/react-query";
import { useTRPC, type reads } from "./trpc";

export { mayRead };

/** Who asks, as every page behind a session reads it. */
export function sessionRead(api: Pick<typeof reads, "session">) {
  return {
    ...api.session.current.queryOptions(),
    staleTime: 60_000,
    // Signed out is an answer (null), not a failure: what fails is the API
    // out of reach, as while it restarts. Two more tries ride that out.
    retry: 2,
  };
}

export function useSession() {
  return useQuery(sessionRead(useTRPC()));
}

/** `mayRead` of the session the page has. */
export function useMayRead(): boolean {
  return mayRead(useSession().data);
}

/** The bases and tables shared with who asks, as every page lists them. */
function catalogRead(api: Pick<typeof reads, "catalog">) {
  return { ...api.catalog.list.queryOptions(), staleTime: 30_000 };
}

export function useCatalog(enabled = true) {
  const answered = useMayRead();
  return useQuery({
    ...catalogRead(useTRPC()),
    enabled: enabled && answered,
  });
}
