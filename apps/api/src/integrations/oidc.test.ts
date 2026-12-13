import { describe, expect, it, vi } from "vitest";
import { AppError } from "@anygriddb/core";
import type { OutboundFetchOptions } from "../outbound/fetch.js";
import {
  oidcFetch,
  oidcRedirectUrl,
  oidcUpdateSchema,
  proveOidcIssuer,
  publicOidc,
} from "./oidc.js";

const reached = vi.hoisted(() => ({ with: [] as unknown[] }));
vi.mock("../outbound/index.js", async (original) => ({
  ...(await original<typeof import("../outbound/index.js")>()),
  outboundFetch: (options: unknown) => {
    reached.with.push(options);
    return () => Promise.reject(new Error("nothing leaves a unit test"));
  },
}));

const DOCUMENT = {
  issuer: "https://idp.example.org",
  authorization_endpoint: "https://idp.example.org/a",
  token_endpoint: "https://idp.example.org/t",
};

/** The code a proof of `issuer` is refused with when the provider answers so. */
async function refusal(
  answer: Response | Error,
  issuer = "https://idp.example.org/",
): Promise<unknown> {
  return proveOidcIssuer(issuer, {
    fetch: () =>
      answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve(answer),
  }).then(
    () => "proved",
    (error: unknown) => (error instanceof AppError ? error.code : error),
  );
}

describe("operator OIDC", () => {
  it("derives the redirect URL from PUBLIC_URL", () => {
    expect(oidcRedirectUrl("https://app.example.org/")).toBe(
      "https://app.example.org/auth/oidc/callback",
    );
    expect(oidcRedirectUrl("https://app.example.org")).toBe(
      "https://app.example.org/auth/oidc/callback",
    );
  });

  it("shows a saved row without its secret, and what the provider asks before any", () => {
    const shown = publicOidc(
      {
        issuer: "https://idp.example.org",
        clientId: "client",
        clientSecretCiphertext: Buffer.from("sealed"),
        clientSecretNonce: Buffer.from("nonce"),
        trustsAddresses: true,
        tlsCa: "a certificate",
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedBy: null,
      },
      "https://app.example.org",
    );
    expect(shown).toEqual({
      configured: true,
      issuer: "https://idp.example.org",
      clientId: "client",
      hasClientSecret: true,
      redirectUrl: "https://app.example.org/auth/oidc/callback",
      logoutUrl: "https://app.example.org/auth/oidc/backchannel-logout",
      startUrl: "https://app.example.org/auth/oidc/start",
      trustsAddresses: true,
      tlsCa: "a certificate",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(publicOidc(null, "https://app.example.org")).toMatchObject({
      configured: false,
      issuer: null,
      hasClientSecret: false,
      redirectUrl: "https://app.example.org/auth/oidc/callback",
      logoutUrl: "https://app.example.org/auth/oidc/backchannel-logout",
      startUrl: "https://app.example.org/auth/oidc/start",
      trustsAddresses: false,
      tlsCa: null,
    });
  });

  it("accepts an issuer and a client, and refuses what is not one", () => {
    const input = { issuer: "https://idp.example.org/", clientId: "client" };
    expect(oidcUpdateSchema.safeParse(input).success).toBe(true);
    expect(
      oidcUpdateSchema.safeParse({ ...input, clientSecret: "secret" }).success,
    ).toBe(true);
    expect(
      oidcUpdateSchema.safeParse({ ...input, issuer: "idp" }).success,
    ).toBe(false);
    expect(
      oidcUpdateSchema.safeParse({ ...input, clientId: " " }).success,
    ).toBe(false);
    expect(
      oidcUpdateSchema.safeParse({ ...input, clientSecret: "" }).success,
    ).toBe(false);
    expect(
      oidcUpdateSchema.safeParse({ ...input, redirectUrl: "https://x.example" })
        .success,
    ).toBe(false);
  });

  it("proves discovery over HTTPS, and refuses what is not it", async () => {
    expect(await refusal(Response.json(DOCUMENT))).toBe("proved");
    for (const issuer of [
      "http://idp.example.org/",
      "https://ada:made-up@idp.example.org/",
      "not an address",
    ]) {
      expect(await refusal(Response.json(DOCUMENT), issuer)).toBe(
        "invalid_oidc",
      );
    }
    for (const answer of [
      new Response("<html>", { status: 200 }),
      Response.json({}, { status: 404 }),
      Response.json({ authorization_endpoint: "https://x.example" }),
      Response.json({ ...DOCUMENT, issuer: undefined }),
      Response.json(null),
    ]) {
      expect(await refusal(answer)).toBe("oidc_no_discovery");
    }
  });

  it("tells a name unknown or a port closed from a certificate unverified", async () => {
    const network = (code: string) => Object.assign(new Error("no"), { code });
    expect(await refusal(network("ECONNREFUSED"))).toBe("oidc_unreachable");
    expect(
      await refusal(
        new AppError("invalid_outbound_target", {
          cause: network("ENOTFOUND"),
        }),
      ),
    ).toBe("oidc_unreachable");
    expect(await refusal(new Response("down", { status: 502 }))).toBe(
      "oidc_unreachable",
    );
    for (const code of [
      "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
      "SELF_SIGNED_CERT_IN_CHAIN",
      "ERR_TLS_CERT_ALTNAME_INVALID",
    ]) {
      expect(await refusal(network(code))).toBe("oidc_tls");
    }
    // An address that may never be reached stays refused as one.
    expect(await refusal(new AppError("invalid_outbound_target"))).toBe(
      "invalid_outbound_target",
    );
  });

  it("says the issuer a document names when it is not the address asked", async () => {
    // A provider's shared address answers discovery, with an issuer no
    // sign-in will accept for it; another misses the last slash.
    const asked = "https://login.example.org/common/v2.0";
    const naming = (issuer: string) => () =>
      Promise.resolve(Response.json({ ...DOCUMENT, issuer }));
    for (const issuer of [
      "https://login.example.org/{tenantid}/v2.0",
      `${asked}/`,
      "not an address",
    ]) {
      await expect(
        proveOidcIssuer(asked, { fetch: naming(issuer) }),
      ).rejects.toMatchObject({ code: "oidc_other_issuer", detail: issuer });
    }
    await proveOidcIssuer(asked, { fetch: naming(asked) });
  });

  it("reaches the provider with its private authority, its addresses checked", () => {
    reached.with.length = 0;
    oidcFetch(undefined);
    oidcFetch("a private authority");
    const [plain, named] = reached.with as OutboundFetchOptions[];
    expect(plain).toMatchObject({ allowPrivate: true, authority: undefined });
    expect(plain?.maxBytes).toBeGreaterThan(0);
    expect(plain?.timeoutMs).toBeGreaterThan(0);
    expect(named?.authority).toBe("a private authority");
  });
});
