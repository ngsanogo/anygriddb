import { AppError } from "@anygriddb/core";
import { sign, verify, type KeyRing } from "../auth/key-ring.js";

/**
 * Where a list of records goes on from (ADR 0208): how many were given
 * before, and the last of them where the list is in the table's own order;
 * there, the total a page before counted too (ADR 0218). A program is given
 * it as one text to send back, and reads nothing in it.
 */
export type NextPage = { given: number; after?: string; counted?: Counted };

/**
 * A total a page announced, and what it was counted for (`of`: the table,
 * the reader and the request, digested): a page asked otherwise counts
 * again.
 */
export type Counted = { total: number; estimated: boolean; of: string };

const WRITTEN =
  /^(\d{1,12})(?:;(\d{1,12})(~?)=([0-9a-f]{16}))?(?::([^\0]{1,1000}))?$/;

/** The most a page's text carries as a total; a larger one is counted again. */
const CARRIED_UP_TO = 999_999_999_999;

export function writeNextPage({ given, after, counted }: NextPage): string {
  const total =
    counted && counted.total <= CARRIED_UP_TO
      ? `;${String(counted.total)}${counted.estimated ? "~" : ""}=${counted.of}`
      : "";
  const place = after === undefined ? "" : `:${after}`;
  return Buffer.from(`${String(given)}${total}${place}`).toString("base64url");
}

/** The place a text names, refused unless it is written as above. */
export function readNextPage(text: string): NextPage {
  const bytes = Buffer.from(text, "base64url");
  const [, given, total, estimated, of, after] =
    WRITTEN.exec(bytes.toString()) ?? [];
  if (given === undefined || bytes.toString("base64url") !== text) {
    throw new AppError("invalid_query", "after");
  }
  return {
    given: Number(given),
    ...(after === undefined ? {} : { after }),
    ...(total === undefined || of === undefined
      ? {}
      : {
          counted: { total: Number(total), estimated: estimated === "~", of },
        }),
  };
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
