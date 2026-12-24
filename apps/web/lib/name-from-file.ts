import { NAME_CHARS } from "@tableurdb/core";

/**
 * The name a file offers for what is made from it: its own without its
 * extension, no longer than the server keeps a name. A field's `maxLength`
 * does not cut a value the page sets itself.
 */
export function nameFromFile(filename: string): string {
  return filename.replace(/\.[^.]+$/, "").slice(0, NAME_CHARS);
}
