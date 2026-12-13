/**
 * A TLS hello to a client's database, part of the outbound service as every
 * connection the instance opens (ADR 0125): for a driver that says a
 * connection failed and not why. It goes where the driver went, trusting the
 * same authorities, sends nothing else, and ends with the handshake.
 */
import { isIP } from "node:net";
import { connect } from "node:tls";
import type { AppError } from "@anygriddb/core";
import { connectionError } from "../sources/connection-error.js";
import type { SourceConnection } from "../sources/types.js";

/** How long a server has to answer. */
const HELLO_MS = 5_000;

/** What went wrong, or null: nothing did, or nobody can say in time. */
export function helloFailure(
  source: Pick<SourceConnection, "host" | "port" | "tlsCa">,
  limitMs = HELLO_MS,
): Promise<AppError | null> {
  return new Promise((resolve) => {
    const socket = connect({
      host: source.host,
      port: source.port,
      ...(source.tlsCa ? { ca: source.tlsCa } : {}),
      ...(isIP(source.host) ? {} : { servername: source.host }),
      timeout: limitMs,
    });
    socket.once("secureConnect", () => {
      // Said goodbye to, so that the server logs no broken connection.
      socket.end();
      resolve(null);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(null);
    });
    socket.on("error", (error) => resolve(connectionError(error)));
  });
}
