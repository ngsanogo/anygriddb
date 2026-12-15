import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The repository's root, for the tests that read its sources. */
export const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

/** Every TypeScript source under a folder, its tests and declarations out. */
export function sources(folder: string, found: string[] = []): string[] {
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) sources(path, found);
    else if (/\.tsx?$/.test(name) && !/\.(test|d)\.tsx?$/.test(name)) {
      found.push(path);
    }
  }
  return found;
}
