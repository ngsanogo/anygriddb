/**
 * A passkey's answer that does not match is refused as such, against a
 * real database: the library raises on it, and that is no fault of the
 * server.
 */
import { createHash, randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Env } from "../env.js";
import { createTestDatabase } from "../test-database.js";
import {
  beginAuthentication,
  beginRegistration,
  finishAuthentication,
  finishRegistration,
} from "./webauthn.js";
import { softwarePasskey } from "./passkey.test-helpers.js";

const suffix = randomBytes(6).toString("hex");
const ORIGIN = "https://grid.example.org";
const env = { PUBLIC_URL: ORIGIN } as unknown as Env;

const encoded = (value: Buffer | string) =>
  Buffer.from(value).toString("base64url");

/** What an authenticator signs over: the party's hash, its flags, its counter. */
function authenticatorData(party: string): string {
  return encoded(
    Buffer.concat([
      createHash("sha256").update(party).digest(),
      // The person was there and verified.
      Buffer.from([0x05]),
      Buffer.from([0, 0, 0, 1]),
    ]),
  );
}

describe("a passkey's answer that does not match", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let userId = "";
  const credentialId = encoded(randomBytes(16));

  /** A sign-in's answer, forged where `forged` says. */
  const assertion = (
    challenge: string,
    forged: { origin?: string; challenge?: string; party?: string },
  ) =>
    ({
      id: credentialId,
      rawId: credentialId,
      type: "public-key",
      clientExtensionResults: {},
      response: {
        clientDataJSON: encoded(
          JSON.stringify({
            type: "webauthn.get",
            challenge: forged.challenge ?? challenge,
            origin: forged.origin ?? ORIGIN,
          }),
        ),
        authenticatorData: authenticatorData(
          forged.party ?? "grid.example.org",
        ),
        signature: encoded(randomBytes(64)),
      },
    }) as never;

  beforeAll(async () => {
    const created = await createTestDatabase("passkey_forged");
    db = created.db;
    close = created.close;
    userId = (
      await db
        .insertInto("users")
        .values({ email: `ada-${suffix}@example.org`, displayName: "Ada" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    await db
      .insertInto("webauthnCredentials")
      .values({
        userId,
        credentialId,
        publicKey: randomBytes(32),
        counter: 0,
      })
      .execute();
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("refuses a sign-in forged in its origin, its challenge, or its party", async () => {
    for (const forged of [
      { origin: "https://evil.example" },
      { challenge: encoded(randomBytes(32)) },
      { party: "evil.example" },
      // Nothing forged but the signature, which no key of ours made.
      {},
    ]) {
      const { challenge } = await beginAuthentication(db, env, userId);
      await expect(
        finishAuthentication(db, env, userId, assertion(challenge, forged)),
      ).rejects.toMatchObject({ code: "webauthn_rejected", status: 401 });
    }
  });

  it("refuses a passkey registered from another origin", async () => {
    const { challenge } = await beginRegistration(db, env, {
      id: userId,
      displayName: "Ada",
    });
    const id = encoded(randomBytes(16));
    await expect(
      finishRegistration(db, env, userId, {
        id,
        rawId: id,
        type: "public-key",
        clientExtensionResults: {},
        response: {
          clientDataJSON: encoded(
            JSON.stringify({
              type: "webauthn.create",
              challenge,
              origin: "https://evil.example",
            }),
          ),
          attestationObject: encoded(randomBytes(64)),
        },
      } as never),
    ).rejects.toMatchObject({ code: "webauthn_rejected", status: 401 });
    // Nothing was kept of it.
    const kept = await db
      .selectFrom("webauthnCredentials")
      .select("credentialId")
      .where("userId", "=", userId)
      .execute();
    expect(kept.map((row) => row.credentialId)).toEqual([credentialId]);
  });
});

describe("a passkey made in software", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let person = { id: "", displayName: "Grace" };

  const stored = (userId: string) =>
    db
      .selectFrom("webauthnCredentials")
      .select(["credentialId", "counter"])
      .where("userId", "=", userId)
      .execute();

  const someone = async (label: string) => ({
    id: (
      await db
        .insertInto("users")
        .values({
          email: `${label}-${randomBytes(4).toString("hex")}-${suffix}@example.org`,
          displayName: label,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id,
    displayName: label,
  });

  /** Registers a passkey for `who`, as the browser would. */
  const registered = async (who: { id: string; displayName: string }) => {
    const passkey = softwarePasskey(ORIGIN);
    const { challenge } = await beginRegistration(db, env, who);
    await finishRegistration(db, env, who.id, passkey.register(challenge));
    return passkey;
  };

  /** Signs in with it, at the counter it reports. */
  const signIn = async (
    who: { id: string },
    passkey: ReturnType<typeof softwarePasskey>,
    answer: { counter: number; verified?: boolean; forged?: boolean },
  ) => {
    const { challenge } = await beginAuthentication(db, env, who.id);
    return finishAuthentication(
      db,
      env,
      who.id,
      passkey.authenticate(challenge, answer),
    );
  };

  beforeAll(async () => {
    const created = await createTestDatabase("passkey_software");
    db = created.db;
    close = created.close;
    person = await someone("Grace");
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("asks the browser for a passkey that verifies its person", async () => {
    const options = await beginRegistration(db, env, person);
    expect(options.rp).toMatchObject({
      name: "AnyGridDB",
      id: "grid.example.org",
    });
    expect(options.attestation).toBe("none");
    expect(options.authenticatorSelection).toMatchObject({
      residentKey: "preferred",
      userVerification: "required",
    });
  });

  it("registers a passkey, then signs in with it as its counter moves on", async () => {
    const who = await someone("counted");
    const passkey = await registered(who);
    expect(await stored(who.id)).toEqual([
      { credentialId: passkey.id, counter: 0 },
    ]);
    await signIn(who, passkey, { counter: 1 });
    await signIn(who, passkey, { counter: 5 });
    expect(await stored(who.id)).toEqual([
      { credentialId: passkey.id, counter: 5 },
    ]);
  });

  it("refuses a counter that does not move on, the mark of a copied passkey", async () => {
    const who = await someone("copied");
    const passkey = await registered(who);
    await signIn(who, passkey, { counter: 3 });
    for (const counter of [3, 2]) {
      await expect(signIn(who, passkey, { counter })).rejects.toMatchObject({
        code: "webauthn_rejected",
      });
    }
    expect(await stored(who.id)).toEqual([
      { credentialId: passkey.id, counter: 3 },
    ]);
  });

  it("takes a passkey that keeps no counter, every time", async () => {
    const who = await someone("uncounted");
    const passkey = await registered(who);
    await signIn(who, passkey, { counter: 0 });
    await signIn(who, passkey, { counter: 0 });
    expect(await stored(who.id)).toEqual([
      { credentialId: passkey.id, counter: 0 },
    ]);
  });

  it("refuses a passkey that did not verify its person, at registration and at sign-in", async () => {
    const who = await someone("unverified");
    const careless = softwarePasskey(ORIGIN);
    const { challenge } = await beginRegistration(db, env, who);
    await expect(
      finishRegistration(
        db,
        env,
        who.id,
        careless.register(challenge, { verified: false }),
      ),
    ).rejects.toMatchObject({ code: "webauthn_rejected" });
    expect(await stored(who.id)).toEqual([]);
    const passkey = await registered(who);
    await expect(
      signIn(who, passkey, { counter: 1, verified: false }),
    ).rejects.toMatchObject({ code: "webauthn_rejected" });
    await signIn(who, passkey, { counter: 1 });
  });

  it("refuses a sign-in that the passkey's own key did not sign, and keeps its counter", async () => {
    const who = await someone("forged-sign-in");
    const passkey = await registered(who);
    await expect(
      signIn(who, passkey, { counter: 1, forged: true }),
    ).rejects.toMatchObject({ code: "webauthn_rejected" });
    expect(await stored(who.id)).toEqual([
      { credentialId: passkey.id, counter: 0 },
    ]);
    await signIn(who, passkey, { counter: 1 });
  });

  it("registers a passkey that vouches for itself, and refuses one whose attestation another key signed", async () => {
    const who = await someone("self-attested");
    const forged = softwarePasskey(ORIGIN);
    const first = await beginRegistration(db, env, who);
    await expect(
      finishRegistration(
        db,
        env,
        who.id,
        forged.register(first.challenge, {
          attestation: "self",
          forged: true,
        }),
      ),
    ).rejects.toMatchObject({ code: "webauthn_rejected" });
    expect(await stored(who.id)).toEqual([]);

    const passkey = softwarePasskey(ORIGIN);
    const second = await beginRegistration(db, env, who);
    await finishRegistration(
      db,
      env,
      who.id,
      passkey.register(second.challenge, { attestation: "self" }),
    );
    expect(await stored(who.id)).toEqual([
      { credentialId: passkey.id, counter: 0 },
    ]);
    await signIn(who, passkey, { counter: 1 });
  });

  it("refuses one person's passkey to another", async () => {
    const owner = await someone("owner");
    const other = await someone("other");
    const passkey = await registered(owner);
    await registered(other);
    await expect(signIn(other, passkey, { counter: 1 })).rejects.toMatchObject({
      code: "webauthn_rejected",
    });
    await signIn(owner, passkey, { counter: 1 });
  });
});
