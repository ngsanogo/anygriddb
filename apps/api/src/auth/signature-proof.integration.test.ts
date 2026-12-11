/**
 * What a row's signature asks (ADR 0162): a step signed `password` takes
 * the password alone; one signed `step_up` takes the password or the
 * authenticator's code; an account with neither signs with a recent
 * sign-in.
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
import { keyRing } from "./key-ring.js";
import {
  FRESH_SIGNATURE_SIGN_IN_MS,
  proveSignature,
} from "./signature-proof.js";

describe("what a signature asks", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  const key = keyRing(randomBytes(32));
  const now = new Date("2026-12-09T08:00:00.000Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);

  beforeAll(async () => {
    const created = await createTestDatabase("signature_proof");
    db = created.db;
    close = created.close;
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  const sign = async (
    shape: FactorShape,
    signature: "password" | "step_up",
    proof: (account: { code: () => string }) => {
      password?: string;
      factorCode?: string;
    },
    startedAt: Date | null = now,
  ) => {
    const account = await accountWith(db, key, shape);
    return proveSignature(db, key, {
      userId: account.id,
      signature,
      startedAt,
      proof: proof(account),
      now,
    });
  };

  it("takes the password alone for a step signed by password", async () => {
    const shape = { password: true, totp: true };
    expect({
      code: await sign(shape, "password", (account) => ({
        factorCode: account.code(),
      })),
      nothing: await sign(shape, "password", () => ({})),
      wrong: await sign(shape, "password", () => ({ password: "not it" })),
      right: await sign(shape, "password", () => ({
        password: FACTOR_PASSWORD,
      })),
    }).toEqual({
      code: "missing",
      nothing: "missing",
      wrong: "wrong",
      right: "ok",
    });
  });

  it("takes the password or the code for a step signed by step-up", async () => {
    const shape = { password: true, totp: true };
    expect({
      code: await sign(shape, "step_up", (account) => ({
        factorCode: account.code(),
      })),
      wrongCode: await sign(shape, "step_up", (account) => ({
        factorCode: otherCode(account.code()),
      })),
      password: await sign(shape, "step_up", () => ({
        password: FACTOR_PASSWORD,
      })),
      nothing: await sign(shape, "step_up", () => ({})),
    }).toEqual({
      code: "ok",
      wrongCode: "wrong",
      password: "ok",
      nothing: "missing",
    });
  });

  it("calls a password wrong where only a code can sign", async () => {
    // An account its identity provider signs in, with an authenticator.
    expect({
      password: await sign({ totp: true }, "step_up", () => ({
        password: FACTOR_PASSWORD,
      })),
      nothing: await sign({ totp: true }, "step_up", () => ({})),
    }).toEqual({ password: "wrong", nothing: "missing" });
  });

  it("takes a recent sign-in where nothing can be typed, and only then", async () => {
    expect({
      recent: await sign(
        {},
        "password",
        () => ({}),
        ago(FRESH_SIGNATURE_SIGN_IN_MS),
      ),
      stale: await sign(
        {},
        "password",
        () => ({}),
        ago(FRESH_SIGNATURE_SIGN_IN_MS + 1),
      ),
      unknown: await sign({}, "step_up", () => ({}), null),
      // What was typed is not looked at.
      typed: await sign({}, "password", () => ({ password: "anything" })),
    }).toEqual({ recent: "ok", stale: "stale", unknown: "stale", typed: "ok" });
  });
});
