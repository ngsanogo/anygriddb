/**
 * What a session shows before it adds or replaces a second factor: nothing
 * for a first authenticator or a first code by email, else the password or
 * a code from the authenticator already there. A passkey, another way in,
 * always asks one of them, when the account has one to ask.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test-database.js";
import {
  accountWith,
  FACTOR_PASSWORD,
  type FactorShape,
  otherCode,
} from "./factor-accounts.test-helpers.js";
import { proveFactorChange } from "./factor-step-up.js";
import { keyRing } from "./key-ring.js";
import type { GivenProof } from "./proofs.js";

const KINDS = ["totp", "passkey", "email"] as const;

describe("a second factor added or replaced", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  const key = keyRing(randomBytes(32));

  beforeAll(async () => {
    const created = await createTestDatabase("factor_step_up");
    db = created.db;
    close = created.close;
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  /** What each kind of change finds, on a new account of that shape. */
  const outcomes = async (
    shape: FactorShape,
    proof: (account: { code: () => string }) => GivenProof,
  ) =>
    Object.fromEntries(
      await Promise.all(
        KINDS.map(async (kind) => {
          const account = await accountWith(db, key, shape);
          return [
            kind,
            await proveFactorChange(db, key, account.id, kind, proof(account)),
          ];
        }),
      ),
    );

  it("asks nothing for a first factor, but the password for a passkey", async () => {
    expect(await outcomes({ password: true }, () => ({}))).toEqual({
      totp: "ok",
      passkey: "missing",
      email: "ok",
    });
    expect(
      await outcomes({ password: true }, () => ({ password: FACTOR_PASSWORD })),
    ).toEqual({ totp: "ok", passkey: "ok", email: "ok" });
    expect(
      await outcomes({ password: true }, () => ({ password: "not it" })),
    ).toEqual({ totp: "ok", passkey: "wrong", email: "ok" });
  });

  it("takes the password or the authenticator's code beside an authenticator", async () => {
    const shape = { password: true, totp: true };
    expect(await outcomes(shape, () => ({}))).toEqual({
      totp: "missing",
      passkey: "missing",
      email: "missing",
    });
    expect(
      await outcomes(shape, (account) => ({ factorCode: account.code() })),
    ).toEqual({
      totp: "ok",
      passkey: "ok",
      email: "ok",
    });
    expect(
      await outcomes(shape, (account) => ({
        factorCode: otherCode(account.code()),
      })),
    ).toEqual({ totp: "wrong", passkey: "wrong", email: "wrong" });
    expect(
      await outcomes(shape, () => ({ password: FACTOR_PASSWORD })),
    ).toEqual({
      totp: "ok",
      passkey: "ok",
      email: "ok",
    });
  });

  it("takes a code once", async () => {
    const account = await accountWith(db, key, { password: true, totp: true });
    const code = account.code();
    const twice = [
      await proveFactorChange(db, key, account.id, "passkey", {
        factorCode: code,
      }),
      await proveFactorChange(db, key, account.id, "passkey", {
        factorCode: code,
      }),
    ];
    expect(twice).toEqual(["ok", "wrong"]);
  });

  it("asks a code of an account with no password but an authenticator", async () => {
    // As an account its identity provider signs in, which chose one.
    expect(await outcomes({ totp: true }, () => ({}))).toEqual({
      totp: "missing",
      passkey: "missing",
      email: "missing",
    });
    expect(
      await outcomes({ totp: true }, (account) => ({
        factorCode: account.code(),
      })),
    ).toEqual({
      totp: "ok",
      passkey: "ok",
      email: "ok",
    });
    // A password it does not have proves nothing.
    expect(
      await outcomes({ totp: true }, () => ({ password: FACTOR_PASSWORD })),
    ).toEqual({ totp: "wrong", passkey: "wrong", email: "wrong" });
  });

  it("keeps the session for an account with nothing to ask", async () => {
    for (const shape of [{}, { email: true }, { passkey: true }]) {
      expect(await outcomes(shape, () => ({}))).toEqual({
        totp: "ok",
        passkey: "ok",
        email: "ok",
      });
    }
  });

  it("asks a passkey's or a mailed code's account for its password", async () => {
    for (const shape of [
      { password: true, passkey: true },
      { password: true, email: true },
    ]) {
      expect(await outcomes(shape, () => ({}))).toEqual({
        totp: "ok",
        passkey: "missing",
        email: "missing",
      });
    }
  });
});
