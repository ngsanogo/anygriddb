import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { copyBuffer } from "../grid/copy-buffer";

/**
 * What the page holds of who was signed in, gone with their session: what
 * it read, what they copied, and the notices still on the screen, which
 * may quote what they typed. The next at this screen may be someone else.
 */
export function forgetPage(queryClient: QueryClient): void {
  queryClient.clear();
  copyBuffer.clear();
  toast.dismiss();
}
