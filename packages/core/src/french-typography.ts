/**
 * French typography, as the catalogs and the server's mail are held to it:
 * a typographic apostrophe, a non-breaking space inside « », and one before
 * a colon, a semicolon, a question mark or an exclamation mark that ends a
 * clause. A mark that opens a piece of code (`?records=`, `!=`) is not one.
 */
const SLIPS = [/'/, / [:;?!](?=\s|$|[»).}])/, /« | »/] as const;

/** Where a French text breaks those rules, with some words around it; null when it keeps them. */
export function frenchTypographySlip(text: string): string | null {
  for (const slip of SLIPS) {
    const found = slip.exec(text);
    if (found)
      return text.slice(Math.max(0, found.index - 24), found.index + 24);
  }
  return null;
}
