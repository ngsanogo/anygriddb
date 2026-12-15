/**
 * A seal's fingerprint is the SHA-256 of every field it sealed: shown only
 * to a reader who may see each of them, or a guess of a hidden one could be
 * tested against it. When the fields it sealed are not known (the step that
 * sealed them is older than the history read), it is not shown.
 */
export function sealFingerprintShown(
  fingerprint: string | null,
  sealed: readonly string[],
  hidden: (name: string) => boolean,
): string | null {
  if (fingerprint === null || sealed.length === 0) return null;
  if (sealed.some((name) => hidden(name))) return null;
  return fingerprint;
}
