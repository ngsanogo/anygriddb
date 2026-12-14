/**
 * Whether an address an OIDC provider says nothing of is taken as
 * verified: only when an administrator said the provider verifies them
 * (ADR 0164), from Administration or the environment.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { keyRing } from "../auth/key-ring.js";
import { issueAuthority } from "../tls/certificate.js";
import { createTestDatabase } from "../test-database.js";
import { clearOidcCache, resolveOidc, saveOidc } from "./oidc.js";

const PUBLIC_URL = "https://grid.example.org";
const ISSUER = "https://idp.example.org";

describe("an OIDC provider's addresses", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let admin = "";
  const key = keyRing(randomBytes(32));
  const discovery = () =>
    Promise.resolve(
      Response.json({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
      }),
    );
  const save = async (change: {
    clientSecret?: string;
    trustsAddresses?: boolean;
    tlsCa?: string | null;
  }) => {
    const saved = await saveOidc(
      db,
      key,
      admin,
      { issuer: ISSUER, clientId: "client", ...change },
      PUBLIC_URL,
      { fetch: discovery },
    );
    clearOidcCache(db);
    return saved.trustsAddresses;
  };
  const trusted = async (env: object = {}) =>
    (await resolveOidc(db, { AUTH_ENCRYPTION_KEY: key, PUBLIC_URL, ...env }))
      .config?.OIDC_TRUST_ADDRESSES;

  beforeAll(async () => {
    const created = await createTestDatabase("oidc_addresses");
    db = created.db;
    close = created.close;
    admin = (
      await db
        .insertInto("users")
        .values({ email: "admin@example.org", displayName: "Admin" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("is off for a new provider, and a save that omits it keeps it", async () => {
    expect(await save({ clientSecret: "secret" })).toBe(false);
    expect(await trusted()).toBe(false);
    expect(await save({ trustsAddresses: true })).toBe(true);
    expect(await save({})).toBe(true);
    expect(await trusted()).toBe(true);
    expect(await save({ trustsAddresses: false })).toBe(false);
    expect(await trusted()).toBe(false);
  });

  it("keeps the authority saved, forgets it when told, and takes no other text", async () => {
    const { cert } = issueAuthority({
      commonName: "Made-up authority",
      names: ["idp.example.org"],
    });
    const known = async () =>
      (await resolveOidc(db, { AUTH_ENCRYPTION_KEY: key, PUBLIC_URL })).config
        ?.OIDC_TLS_CA;
    await save({ clientSecret: "secret", tlsCa: cert });
    const saved = await known();
    expect(saved?.trim()).toBe(cert.trim());
    await save({});
    expect(await known()).toBe(saved);
    await expect(
      save({
        tlsCa:
          "-----BEGIN CERTIFICATE-----\nbm90IG9uZQ==\n-----END CERTIFICATE-----",
      }),
    ).rejects.toMatchObject({ code: "invalid_certificate" });
    expect(await known()).toBe(saved);
    await save({ tlsCa: null });
    expect(await known()).toBeUndefined();
  });

  it("is the environment's when it names the provider, off unless it says so", async () => {
    const env = {
      OIDC_ISSUER: ISSUER,
      OIDC_CLIENT_ID: "client",
      OIDC_CLIENT_SECRET: "secret",
      OIDC_REDIRECT_URL: `${PUBLIC_URL}/auth/oidc/callback`,
    };
    await save({ trustsAddresses: true });
    expect(await trusted(env)).toBe(false);
    expect(await trusted({ ...env, OIDC_TRUST_ADDRESSES: true })).toBe(true);
  });
});
