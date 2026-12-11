import { randomUUID } from "node:crypto";
import { AppError, ceilingOf } from "@anygriddb/core";
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  UnsecuredJWT,
  type CryptoKey,
  type JWTVerifyGetKey,
} from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { verifyLogoutToken } from "./oidc-logout.js";

const ISSUER = "https://idp.example.org";
const CLIENT = "grid";
const EVENT = "http://schemas.openid.net/event/backchannel-logout"; // NOSONAR: the name the specification gives this event, never fetched
const MAX_LENGTH = ceilingOf("protocol.logout_token_chars");

let privateKey: CryptoKey;
let keys: JWTVerifyGetKey;

beforeAll(async () => {
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  keys = createLocalJWKSet({
    keys: [{ ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" }],
  });
});

type Options = {
  issuer?: string;
  audience?: string;
  issuedAt?: number | null;
  /** A header parameter nobody reads, to set the token's length. */
  headerPad?: string;
};

/** A logout token as a provider signs it, with these claims over the usual. */
const signed = (claims: Record<string, unknown>, options: Options = {}) => {
  const now = Math.floor(Date.now() / 1000);
  const token = new SignJWT({
    events: { [EVENT]: {} },
    jti: randomUUID(),
    ...claims,
  })
    .setProtectedHeader({
      alg: "ES256",
      kid: "k1",
      typ: "logout+jwt",
      ...(options.headerPad ? { pad: options.headerPad } : {}),
    })
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience(options.audience ?? CLIENT)
    .setExpirationTime(now + 120);
  if (options.issuedAt !== null) token.setIssuedAt(options.issuedAt ?? now);
  return token.sign(privateKey);
};

const verify = (token: unknown) =>
  verifyLogoutToken(token, { issuer: ISSUER, clientId: CLIENT, keys });

/** The code it is refused with, or "accepted". */
const outcome = async (token: unknown) => {
  try {
    await verify(token);
    return "accepted";
  } catch (error) {
    return error instanceof AppError ? error.code : String(error);
  }
};

describe("a provider's logout token", () => {
  it("names a subject, a session of the provider, or both", async () => {
    expect(await verify(await signed({ jti: "a", sub: "s1" }))).toEqual({
      jti: "a",
      subject: "s1",
    });
    expect(await verify(await signed({ jti: "b", sid: "one" }))).toEqual({
      jti: "b",
      sid: "one",
    });
    expect(
      await verify(await signed({ jti: "c", sub: "s1", sid: "one" })),
    ).toEqual({ jti: "c", subject: "s1", sid: "one" });
  });

  it("is refused when it names nobody, or not as text", async () => {
    const tokens = {
      nobody: await signed({}),
      emptySubject: await signed({ sub: "" }),
      emptySession: await signed({ sid: "" }),
      numberSubject: await signed({ sub: 42 }),
      numberSession: await signed({ sid: 42 }),
      numberId: await signed({ sub: "s1", jti: 42 }),
      noId: await signed({ sub: "s1", jti: undefined }),
    };
    const outcomes = Object.fromEntries(
      await Promise.all(
        Object.entries(tokens).map(async ([name, token]) => [
          name,
          await outcome(token),
        ]),
      ),
    );
    expect(outcomes).toEqual(
      Object.fromEntries(
        Object.keys(tokens).map((name) => [name, "invalid_credentials"]),
      ),
    );
  });

  it("is refused when it is not a logout", async () => {
    const tokens = {
      noEvents: await signed({ sub: "s1", events: undefined }),
      noEvent: await signed({ sub: "s1", events: {} }),
      nullEvents: await signed({ sub: "s1", events: null }),
      textEvents: await signed({ sub: "s1", events: EVENT }),
      textEvent: await signed({ sub: "s1", events: { [EVENT]: "yes" } }),
      // A sign-in's token carries a nonce; a logout never does.
      nonce: await signed({ sub: "s1", nonce: "n" }),
    };
    const outcomes = Object.fromEntries(
      await Promise.all(
        Object.entries(tokens).map(async ([name, token]) => [
          name,
          await outcome(token),
        ]),
      ),
    );
    expect(outcomes).toEqual(
      Object.fromEntries(
        Object.keys(tokens).map((name) => [name, "invalid_credentials"]),
      ),
    );
  });

  it("is refused when another signed it, for another, or long ago", async () => {
    const now = Math.floor(Date.now() / 1000);
    const secret = new TextEncoder().encode("a secret the client also holds!!");
    const tokens = {
      anotherIssuer: await signed(
        { sub: "s1" },
        { issuer: "https://other.example.org" },
      ),
      anotherClient: await signed({ sub: "s1" }, { audience: "another" }),
      noIssuedAt: await signed({ sub: "s1" }, { issuedAt: null }),
      tooOld: await signed({ sub: "s1" }, { issuedAt: now - 3600 }),
      shared: await new SignJWT({
        events: { [EVENT]: {} },
        jti: "j",
        sub: "s1",
      })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuer(ISSUER)
        .setAudience(CLIENT)
        .setIssuedAt(now)
        .sign(secret),
      unsigned: new UnsecuredJWT({
        events: { [EVENT]: {} },
        jti: "j",
        sub: "s1",
      })
        .setIssuer(ISSUER)
        .setAudience(CLIENT)
        .setIssuedAt(now)
        .encode(),
      notAToken: "not-a-token",
      notText: 42,
      missing: undefined,
    };
    const outcomes = Object.fromEntries(
      await Promise.all(
        Object.entries(tokens).map(async ([name, token]) => [
          name,
          await outcome(token),
        ]),
      ),
    );
    expect(outcomes).toEqual(
      Object.fromEntries(
        Object.keys(tokens).map((name) => [name, "invalid_credentials"]),
      ),
    );
  });

  it("is read up to its ceiling, and refused past it", async () => {
    // A signature's length is fixed: pad a claim, and the header, until
    // the token is as long as the ceiling allows, then one character
    // longer (base64 skips some lengths: the header's pad reaches them).
    const sized = async (length: number) => {
      for (const headerPad of ["", "a", "ab"]) {
        for (let pad = (length * 3) / 4 - 400; pad < length; pad += 1) {
          const token = await signed(
            { sub: "s1", pad: "x".repeat(pad) },
            { headerPad },
          );
          if (token.length === length) return token;
          if (token.length > length) break;
        }
      }
      throw new Error(`no token of ${length} characters`);
    };
    const longest = await sized(MAX_LENGTH);
    const tooLong = await sized(MAX_LENGTH + 1);
    expect(await outcome(longest)).toBe("accepted");
    expect(await outcome(tooLong)).toBe("invalid_credentials");
  });
});
