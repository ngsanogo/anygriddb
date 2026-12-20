import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { copyBuffer } from "../components/grid/copy-buffer";
import { sessionRead } from "./session";
import { useTRPC } from "./trpc";

/**
 * What follows a session that changes whose eyes it has: an administrator
 * starts acting as someone, or stops. The home page opens, who asks is read
 * again, and everything read until then is forgotten: the bases of one
 * person were listed to the other. The page goes first: one of
 * administration would say that it is closed, for a moment, on its way out.
 */
export function useChangedIdentity(): () => Promise<void> {
  const api = useTRPC();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    const session = sessionRead(api);
    copyBuffer.clear();
    await navigate({ to: "/" });
    await queryClient.refetchQueries({ queryKey: session.queryKey });
    const kept = JSON.stringify(session.queryKey);
    await queryClient.resetQueries({
      predicate: (query) => JSON.stringify(query.queryKey) !== kept,
    });
  };
}
