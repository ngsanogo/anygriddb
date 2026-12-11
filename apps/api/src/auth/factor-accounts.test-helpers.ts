/**
 * Accounts shaped by what they sign in with, for the tests of what each
 * must prove: a password or none, an authenticator, a passkey, a code by
 * email.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { hashPassword } from "./argon2.js";
import type { KeyRing } from "./key-ring.js";
import { saveTotpSecret } from "./totp.js";
import { decodeBase32, generateTotpSecret, totpCode } from "./totp-code.js";

export const FACTOR_PASSWORD = "correct horse battery staple";

export type FactorShape = {
  password?: boolean;
  totp?: boolean;
  passkey?: boolean;
  email?: boolean;
};

export async function accountWith(
  db: Database,
  key: KeyRing,
  shape: FactorShape,
): Promise<{ id: string; code: () => string }> {
  const { id } = await db
    .insertInto("users")
    .values({
      email: `shaped-${randomBytes(5).toString("hex")}@example.org`,
      displayName: "Shaped",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (shape.password) {
    await db
      .insertInto("passwordHashes")
      .values({ userId: id, hash: await hashPassword(FACTOR_PASSWORD) })
      .execute();
  }
  const secret = generateTotpSecret();
  if (shape.totp) await saveTotpSecret(db, id, secret, key, 0);
  if (shape.passkey) {
    await db
      .insertInto("webauthnCredentials")
      .values({
        userId: id,
        credentialId: randomBytes(16).toString("base64url"),
        publicKey: randomBytes(32),
      })
      .execute();
  }
  if (shape.email) {
    await db.insertInto("emailFactors").values({ userId: id }).execute();
  }
  // The next step's code: one the account has not used yet.
  return {
    id,
    code: () => totpCode(decodeBase32(secret), Date.now() + 30_000),
  };
}

/** A code of six digits that is not the one given. */
export function otherCode(code: string): string {
  return String((Number(code) + 500_000) % 1_000_000).padStart(6, "0");
}
