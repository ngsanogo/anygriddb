import { AppError } from "@anygriddb/core";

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
