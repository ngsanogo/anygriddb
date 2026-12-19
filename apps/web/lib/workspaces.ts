import { useQuery } from "@tanstack/react-query";
import { useMayRead } from "./session";
import { useTRPC, type RouterOutputs } from "./trpc";

export type Workspace = RouterOutputs["catalog"]["workspaces"][number];

/** The workspaces the person is in, the oldest first. */
export function useWorkspaces() {
  const api = useTRPC();
  const answered = useMayRead();
  return useQuery({
    ...api.catalog.workspaces.queryOptions(),
    staleTime: 30_000,
    enabled: answered,
  });
}
