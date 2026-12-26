import type { Database } from "@tableurdb/db";
import { factorMethods } from "./access.js";
import {
  backupCodeHashes,
  generateBackupCode,
  hashBackupCode,
} from "./backup-code.js";
import type { KeyRing } from "./key-ring.js";

/** How many codes an account is given at once. */
const CODES_GIVEN = 8;

export async function replaceBackupCodes(
  db: Database,
  userId: string,
  hashes: string[],
): Promise<void> {
  // The old codes stop working only once the new ones exist.
  await db.transaction().execute(async (tx) => {
    // One list at a time: of two made together, the second would not see
    // the first's codes, and leave them working beside its own.
    await tx
      .selectFrom("users")
      .select("id")
      .where("id", "=", userId)
      .forUpdate()
      .execute();
    await tx.deleteFrom("backupCodes").where("userId", "=", userId).execute();
    if (hashes.length === 0) return;
    await tx
      .insertInto("backupCodes")
      .values(hashes.map((codeHash) => ({ userId, codeHash })))
      .execute();
  });
}

/** New codes in place of any the account had, to be shown this once. */
export async function giveBackupCodes(
  db: Database,
  userId: string,
  key: KeyRing,
): Promise<string[]> {
  const codes = Array.from({ length: CODES_GIVEN }, () => generateBackupCode());
  await replaceBackupCodes(
    db,
    userId,
    codes.map((code) => hashBackupCode(code, key)),
  );
  return codes;
}

/** How many of the account's codes still work: each does once. */
export async function backupCodesLeft(
  db: Database,
  userId: string,
): Promise<number> {
  const row = await db
    .selectFrom("backupCodes")
    .select((eb) => eb.fn.countAll<string>().as("left"))
    .where("userId", "=", userId)
    .where("usedAt", "is", null)
    .executeTakeFirstOrThrow();
  return Number(row.left);
}

/**
 * For an account that sets up a factor: the codes it saved stay good, and
 * new ones are given when none works any more.
 */
export async function backupCodesIfNone(
  db: Database,
  userId: string,
  key: KeyRing,
): Promise<string[]> {
  if ((await backupCodesLeft(db, userId)) > 0) return [];
  return giveBackupCodes(db, userId, key);
}

/**
 * With no second factor left, the backup codes go too, whichever factor
 * was the last: the next one set up gives new ones, and old codes must not
 * outlive what they stood in for.
 */
export async function dropCodesOfNoFactor(
  db: Database,
  userId: string,
): Promise<void> {
  if ((await factorMethods(db, userId)).length > 0) return;
  await db.deleteFrom("backupCodes").where("userId", "=", userId).execute();
}

/**
 * Uses a code once. One statement marks it used, so two sign-ins racing
 * with the same code cannot both pass.
 */
export async function consumeBackupCode(
  db: Database,
  userId: string,
  code: string,
  key: KeyRing,
): Promise<boolean> {
  const used = await db
    .updateTable("backupCodes")
    .set({ usedAt: new Date() })
    .where("userId", "=", userId)
    .where("codeHash", "in", backupCodeHashes(code, key))
    .where("usedAt", "is", null)
    .returning("id")
    .executeTakeFirst();
  return Boolean(used);
}
