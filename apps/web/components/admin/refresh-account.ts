import { useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "../../lib/trpc";

/**
 * Reads again what Administration shows of an account once a role or a
 * setting of it changed: its sheet, its line in the list, and what its
 * roles let it do on a base.
 */
export function useRefreshAccount(): () => Promise<void> {
  const api = useTRPC();
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all(
      [
        api.admin.account.queryKey(),
        api.admin.users.queryKey(),
        api.admin.access.effective.queryKey(),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  };
}
