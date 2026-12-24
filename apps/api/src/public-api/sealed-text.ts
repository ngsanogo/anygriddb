/**
 * A text an answer gives for a later call to send back: what it holds, and
 * a signature only this instance can make. A text anyone else wrote, or
 * one sealed for another use, is not opened.
 */
import { sign, verify, type KeyRing, type KeyUse } from "../auth/key-ring.js";

export function sealText(keys: KeyRing, use: KeyUse, payload: string): string {
  return `${payload}.${sign(keys, use, payload).toString("base64url")}`;
}

/** What a sealed text holds, or undefined when it is not this use's own. */
export function openSealedText(
  keys: KeyRing,
  use: KeyUse,
  text: string,
): string | undefined {
  const split = text.lastIndexOf(".");
  const payload = text.slice(0, Math.max(split, 0));
  const macText = text.slice(split + 1);
  const mac = Buffer.from(macText, "base64url");
  // Asked of every text, whatever it looks like: no key signed an empty one.
  const signed = verify(keys, use, payload, mac);
  // A signature is written one way: the way it was given.
  const asGiven = mac.toString("base64url") === macText;
  return signed && asGiven && payload !== "" ? payload : undefined;
}
