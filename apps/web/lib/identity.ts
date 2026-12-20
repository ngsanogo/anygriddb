import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { copyBuffer } from "../components/grid/copy-buffer";
import { sessionRead } from "./session";
import { useTRPC } from "./trpc";

/**
 * What follows a session that changes whose eyes it has: an administrator
 * starts acting as someone, or stops. Who asks is read again, the home page
 * opens, and everything read until then is forgotten: the bases of one
 * person were listed to the other.
 */
export function useChangedIdentity(): () => Promise<void> {
  const api = useTRPC();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    const session = sessionRead(api);
    await queryClient.refetchQueries({ queryKey: session.queryKey });
    copyBuffer.clear();
    await navigate({ to: "/" });
    const kept = JSON.stringify(session.queryKey);
    await queryClient.resetQueries({
      predicate: (query) => JSON.stringify(query.queryKey) !== kept,
    });
  };
}
