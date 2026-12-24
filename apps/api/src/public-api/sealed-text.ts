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
  const payload = split > 0 ? text.slice(0, split) : "";
  const macText = split > 0 ? text.slice(split + 1) : "";
  const mac = Buffer.from(macText, "base64url");
  return payload === "" ||
    macText === "" ||
    mac.toString("base64url") !== macText ||
    !verify(keys, use, payload, mac)
    ? undefined
    : payload;
}
