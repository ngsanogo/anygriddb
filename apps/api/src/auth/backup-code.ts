import { randomInt } from "node:crypto";
import { typedCode } from "@tableurdb/core";
import { sign, signatures, type KeyRing } from "./key-ring.js";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const LENGTH = 10;

/**
 * Random backup code, each character drawn uniformly (`randomInt` rejects
 * the draws a modulo would bias). Stored codes are HMAC-SHA-256 under the
 * instance's current key for this use, not a password hash. Codes stored
 * under an earlier key, or under the key itself before it had an
 * identifier, still match until they are used. A code stored as a bare
 * SHA-256, which anyone holding the database could test offline, does not.
 */
export function generateBackupCode(): string {
  let code = "";
  for (let index = 0; index < LENGTH; index += 1) {
    code += ALPHABET.charAt(randomInt(ALPHABET.length));
  }
  return code;
}

function normalizeBackupCode(code: string): string {
  return typedCode(code).replace(/-/g, "").toUpperCase();
}

export function hashBackupCode(code: string, key: KeyRing): string {
  return sign(key, "backup-code", normalizeBackupCode(code)).toString("hex");
}

/** Every form a stored code may have: one matches, whatever key hashed it. */
export function backupCodeHashes(code: string, key: KeyRing): string[] {
  return signatures(key, "backup-code", normalizeBackupCode(code)).map((hash) =>
    hash.toString("hex"),
  );
}
