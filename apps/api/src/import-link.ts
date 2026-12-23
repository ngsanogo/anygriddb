import { AppError, ceilingOf } from "@tableurdb/core";
import { cleanFilename } from "./attachments.js";
import { linkedFilename } from "./import-file.js";
import { downloadOutbound, type OutboundReach } from "./outbound/index.js";
import { type LinkWant, shareFileAddress } from "./share-address.js";

const DOWNLOAD_TIMEOUT_MS = ceilingOf("timeout.download_ms");

/** How a link is reached, when a test says otherwise. */
export type LinkReach = Omit<OutboundReach, "allowPrivate">;

/**
 * Reads the file at an address a person gives into `link.path` (ADR
 * 0188), or the file a known service's share link shows (ADR 0192), and
 * names it.
 */
export async function readLink(
  reach: LinkReach | undefined,
  link: { url: string; want: LinkWant; path: string; maxBytes: number },
): Promise<{ filename: string; size: number }> {
  try {
    const read = await downloadOutbound({
      ...reach,
      allowPrivate: false,
      url: shareFileAddress(link.url, link.want),
      path: link.path,
      maxBytes: link.maxBytes,
      timeoutMs: DOWNLOAD_TIMEOUT_MS,
    });
    return { filename: cleanFilename(linkedFilename(read)), size: read.size };
  } catch (error) {
    // The service's word for a refused address names a relaxation an
    // administrator may grant: none is, for a link.
    if (error instanceof AppError && error.code === "invalid_outbound_target") {
      throw new AppError("download_address_refused", { cause: error });
    }
    throw error;
  }
}
