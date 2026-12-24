import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useErrorText } from "./errors";
import { useMayRead } from "./session";
import { trpc, useTRPC } from "./trpc";
import { sayAndReport } from "./act";

type PinTarget = { baseId: string } | { tableId: string };

/** The person's pins and recent tables, and a way to pin or unpin. */
export function useShortcuts() {
  const api = useTRPC();
  const queryClient = useQueryClient();
  const errorText = useErrorText();
  const reads = useMayRead();
  const list = useQuery({
    ...api.shortcuts.list.queryOptions(),
    enabled: reads,
  });
  const pinnedBases = new Set(list.data?.pinnedBases ?? []);
  const pinnedTables = new Set(list.data?.pinnedTables ?? []);
  const setPinned = useCallback(
    async (target: PinTarget, pinned: boolean) => {
      try {
        await trpc.shortcuts.pin.mutate({ ...target, pinned });
        await queryClient.invalidateQueries({
          queryKey: api.shortcuts.list.queryKey(),
        });
      } catch (cause) {
        sayAndReport(cause, errorText);
      }
    },
    [api, queryClient, errorText],
  );
  return {
    data: list.data,
    error: list.error,
    /** On its way for the first time (`useDrawnTogether`). */
    isLoading: list.isLoading,
    pinnedBases,
    pinnedTables,
    setPinned,
  };
}
