import { z } from "zod";

/**
 * A code as its person typed it, without its spaces: an authenticator app
 * shows six digits in two groups, "123 456", and a list of backup codes
 * may be kept in groups too.
 */
export function typedCode(text: string): string {
  return text.replace(/\s/gu, "");
}

/** The six digits of an authenticator, or of a mail. */
export const sixDigitsSchema = z
  .string()
  .max(32)
  .overwrite(typedCode)
  .regex(/^\d{6}$/);

/** Whether what is typed holds the six digits, to say so before sending. */
export function holdsSixDigits(text: string): boolean {
  return sixDigitsSchema.safeParse(text).success;
}

/** One of an account's backup codes, whatever its case or its groups. */
export const backupCodeTypedSchema = z
  .string()
  .max(64)
  .overwrite(typedCode)
  .min(8)
  .max(32)
  .regex(/^[A-Za-z0-9-]+$/);

/** Whether what is typed may be one, to say so before sending. */
export function mayBeBackupCode(text: string): boolean {
  return backupCodeTypedSchema.safeParse(text).success;
}
