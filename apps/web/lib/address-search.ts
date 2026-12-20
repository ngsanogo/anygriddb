/**
 * The values after the `?` of an address. The app writes them with their
 * type (`?runs=true`, `?step=2`), and quotes a text that would read as one
 * (`?user="2024"`). Others write them too, as plain text: an email's link to
 * a row, an application that asks for access. What they wrote is kept
 * exactly: a client's key `1.10` is not 1.1, nor is `9007199254740993` the
 * nearest number a browser holds.
 */
import { parseSearchWith, stringifySearchWith } from "@tanstack/react-router";
import { z } from "zod";

/** The value the app wrote this way; throws when it writes it another. */
function writtenHere(text: string): unknown {
  const value: unknown = JSON.parse(text);
  if (JSON.stringify(value) !== text) {
    throw new SyntaxError("Not as the app writes it");
  }
  // A text is quoted only when it is JSON itself.
  if (typeof value === "string") JSON.parse(value);
  return value;
}

export const parseSearch = parseSearchWith(writtenHere);
export const stringifySearch = stringifySearchWith(JSON.stringify, writtenHere);

/** A value others write in an address: the text it was, whatever it reads as. */
export const addressText = z
  .unknown()
  .transform((value) =>
    value === undefined || typeof value === "string"
      ? value
      : JSON.stringify(value),
  );

/** The page shown, opened on a row: what "Copy row link" gives. */
export function rowLink(
  { origin, pathname }: Pick<Location, "origin" | "pathname">,
  rowId: string,
): string {
  return `${origin}${pathname}?row=${encodeURIComponent(rowId)}`;
}
