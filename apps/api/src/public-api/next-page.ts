import { AppError } from "@anygriddb/core";
import { sign, verify, type KeyRing } from "../auth/key-ring.js";

/**
 * Where a list of records goes on from (ADR 0208): how many were given
 * before, and the last of them where the list is in the table's own order.
 * A program is given it as one text to send back, and reads nothing in it.
 */
export type NextPage = { given: number; after?: string };

const WRITTEN = /^(\d{1,12})(?::([^\0]{1,1000}))?$/;

export function writeNextPage({ given, after }: NextPage): string {
  return Buffer.from(
    after === undefined ? String(given) : `${String(given)}:${after}`,
  ).toString("base64url");
}

/** The place a text names, refused unless it is written as above. */
export function readNextPage(text: string): NextPage {
  const bytes = Buffer.from(text, "base64url");
  const [, given, after] = WRITTEN.exec(bytes.toString()) ?? [];
  if (given === undefined || bytes.toString("base64url") !== text) {
    throw new AppError("invalid_query", "after");
  }
  return { given: Number(given), ...(after === undefined ? {} : { after }) };
}

const CURSOR = "list-cursor" as const;

/**
 * The text a page gives back: what `writeNextPage` holds, and a signature
 * only this instance can make. A count or a place written by anyone else
 * is not a page's (ADR 0208).
 */
export function sealNextPage(keys: KeyRing, page: NextPage): string {
  const payload = writeNextPage(page);
  return `${payload}.${sign(keys, CURSOR, payload).toString("base64url")}`;
}

/** The place a page's own text names, refused for any other text. */
export function openNextPage(keys: KeyRing, text: string): NextPage {
  const split = text.lastIndexOf(".");
  const payload = split > 0 ? text.slice(0, split) : "";
  const macText = split > 0 ? text.slice(split + 1) : "";
  const mac = Buffer.from(macText, "base64url");
  if (
    payload === "" ||
    macText === "" ||
    mac.toString("base64url") !== macText ||
    !verify(keys, CURSOR, payload, mac)
  ) {
    throw new AppError("invalid_query", "after");
  }
  return readNextPage(payload);
}
