import { createPrivateKey, X509Certificate } from "node:crypto";
import { once } from "node:events";
import { createServer, type AddressInfo, type Server } from "node:net";
import { createServer as createTlsServer } from "node:tls";
import { afterEach, describe, expect, it, vi } from "vitest";
import { issueAuthority, issueServer } from "../tls/certificate.js";
import { helloFailure } from "./source-hello.js";

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

async function listening(server: Server): Promise<number> {
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return (server.address() as AddressInfo).port;
}

const authority = issueAuthority({
  commonName: "Test authority",
  names: ["127.0.0.1"],
});
const identity = issueServer({
  names: ["127.0.0.1"],
  authority: {
    cert: authority.cert,
    key: createPrivateKey(authority.key),
    publicKey: new X509Certificate(authority.cert).publicKey,
    commonName: "Test authority",
  },
});

describe("a TLS hello to a client's database", () => {
  it("finds nothing wrong with a server its authority vouches for", async () => {
    let shaken = 0;
    const port = await listening(
      createTlsServer({ key: identity.key, cert: identity.cert }, () => {
        shaken += 1;
      }),
    );
    expect(
      await helloFailure({ host: "127.0.0.1", port, tlsCa: authority.cert }),
    ).toBeNull();
    // Null is also what nobody could say: the handshake did end well.
    await vi.waitFor(() => {
      expect(shaken).toBe(1);
    });
  });

  it("says which fault the certificate has", async () => {
    const port = await listening(
      createTlsServer({ key: identity.key, cert: identity.cert }),
    );
    const unknown = await helloFailure({
      host: "127.0.0.1",
      port,
      tlsCa: null,
    });
    expect(unknown?.code).toBe("source_tls_failed");
    expect(unknown?.detail).toMatch(/^UNABLE_TO_/);
    expect(
      await helloFailure({ host: "localhost", port, tlsCa: authority.cert }),
    ).toMatchObject({
      code: "source_tls_failed",
      detail: "ERR_TLS_CERT_ALTNAME_INVALID",
    });
  });

  it("tells a server in clear from a closed port", async () => {
    const server = createServer((socket) => {
      socket.on("error", () => undefined);
      socket.once("data", () => socket.end());
    });
    const port = await listening(server);
    expect(
      (await helloFailure({ host: "127.0.0.1", port, tlsCa: null }))?.code,
    ).toBe("source_tls_unavailable");
    server.close();
    await once(server, "close");
    expect(
      await helloFailure({ host: "127.0.0.1", port, tlsCa: null }),
    ).toMatchObject({ code: "source_unreachable", detail: "ECONNREFUSED" });
  });

  it("does not wait for a server that never answers", async () => {
    const held: Array<{ destroy: () => void }> = [];
    const port = await listening(createServer((socket) => held.push(socket)));
    expect(
      await helloFailure({ host: "127.0.0.1", port, tlsCa: null }, 50),
    ).toBeNull();
    for (const socket of held) socket.destroy();
  });
});
