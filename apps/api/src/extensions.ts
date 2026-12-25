/**
 * Extensions (ADR 0240): pages the operator installed, each in a folder of
 * `EXTENSIONS_DIR` beside its `extension.json`. They are read once, when
 * the instance starts, and their files are served to anyone who asks, as
 * the application's own are: a frame without an origin carries no session
 * to ask with. Every answer says what the page it makes may do: run its
 * own scripts, with no origin, and reach nothing.
 */
import { declaredRoute } from "./access/routes.js";
import {
  EXTENSION_FILE_BYTES,
  EXTENSION_ID,
  EXTENSION_MANIFEST,
  EXTENSIONS_PATH,
  MAX_EXTENSIONS,
  extensionFileType,
  extensionManifestSchema,
  type InstalledExtension,
} from "@tableurdb/core";
import type { FastifyInstance } from "fastify";
import { createReadStream } from "node:fs";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { join, sep } from "node:path";
import { publicErrorBody } from "./http.js";

/** A manifest larger than this is no manifest. */
const MANIFEST_BYTES = 65_536;

/**
 * Why a folder of `EXTENSIONS_DIR` is not an extension: its `name` is no
 * address, it holds no `manifest` that can be read, the manifest says
 * something refused, its `entry` page is missing, or the instance holds
 * `too_many` already.
 */
export type ExtensionRefusal =
  | "name"
  | "manifest_missing"
  | "manifest_refused"
  | "entry_missing"
  | "too_many";

export type Extensions = {
  /** The folder they were read from; null when the instance names none. */
  dir: string | null;
  /** The folder is named and could not be read: missing, or closed. */
  unread: boolean;
  /** Those installed, by their names. */
  installed: readonly InstalledExtension[];
  /** The folders left out, and why. */
  refused: readonly { folder: string; reason: ExtensionRefusal }[];
};

export const NO_EXTENSIONS: Extensions = {
  dir: null,
  unread: false,
  installed: [],
  refused: [],
};

async function manifestOf(
  folder: string,
): Promise<InstalledExtension | ExtensionRefusal> {
  const id = folder.slice(folder.lastIndexOf(sep) + 1);
  let text: string;
  try {
    const file = join(folder, EXTENSION_MANIFEST);
    if ((await stat(file)).size > MANIFEST_BYTES) return "manifest_refused";
    text = await readFile(file, "utf8");
  } catch {
    return "manifest_missing";
  }
  let said: unknown;
  try {
    said = JSON.parse(text);
  } catch {
    return "manifest_refused";
  }
  const manifest = extensionManifestSchema.safeParse(said);
  if (!manifest.success) return "manifest_refused";
  if (!(await fileWithin(folder, manifest.data.entry))) return "entry_missing";
  return { id, ...manifest.data };
}

/**
 * The file `path` names inside `folder`, where it really is, and its
 * size; nothing for one that is missing, is no plain file, is too large,
 * or that a link leads out of the folder.
 */
async function fileWithin(
  folder: string,
  path: string,
): Promise<{ path: string; size: number; changed: number } | undefined> {
  try {
    const root = await realpath(folder);
    const real = await realpath(join(root, path));
    if (!real.startsWith(root + sep)) return undefined;
    const found = await stat(real);
    if (!found.isFile() || found.size > EXTENSION_FILE_BYTES) return undefined;
    return { path: real, size: found.size, changed: found.mtimeMs };
  } catch {
    return undefined;
  }
}

/**
 * The extensions of `dir`, in the order of their names. A folder that is
 * not one is left out and named, and the others are kept: one bad
 * manifest does not take the instance's extensions away. A `dir` that
 * cannot be read holds none, and says so: the instance starts all the
 * same, without what a mount forgotten would have brought.
 */
export async function readExtensions(
  dir: string | undefined,
): Promise<Extensions> {
  if (!dir) return NO_EXTENSIONS;
  let names: string[];
  try {
    names = (await readdir(dir)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  } catch {
    return { dir, unread: true, installed: [], refused: [] };
  }
  // A folder, or a link to one: a file beside them (a note, an archive)
  // is no extension and is not named.
  const folders: string[] = [];
  for (const name of names) {
    const found = await stat(join(dir, name)).catch(() => null);
    if (found?.isDirectory()) folders.push(name);
  }
  const installed: InstalledExtension[] = [];
  const refused: { folder: string; reason: ExtensionRefusal }[] = [];
  for (const folder of folders) {
    // A folder the system or an editor left (`.git`, `lost+found`) is
    // named as any other: the operator sees why it is not offered.
    if (!EXTENSION_ID.test(folder)) {
      refused.push({ folder, reason: "name" });
      continue;
    }
    if (installed.length >= MAX_EXTENSIONS) {
      refused.push({ folder, reason: "too_many" });
      continue;
    }
    const read = await manifestOf(join(dir, folder));
    if (typeof read === "string") refused.push({ folder, reason: read });
    else installed.push(read);
  }
  return { dir, unread: false, installed, refused };
}

/**
 * What a page of an extension may do, said with each of its files.
 *
 * `sandbox allow-scripts` gives the page no origin: it has no cookie, no
 * storage, and a request it made would carry no session. It loads its own
 * files and nothing else, and `connect-src 'none'` leaves it no way to
 * send what it is given: no request, no socket, no form, no window, no
 * peer connection. It is drawn by the instance's own pages only.
 *
 * A page without an origin does not match `'self'` in every browser, so
 * the instance's address is named as well.
 */
export function extensionPolicy(publicUrl: string): string {
  const own = `'self' ${new URL(publicUrl).origin}`;
  return [
    "sandbox allow-scripts",
    "default-src 'none'",
    `script-src ${own}`,
    "script-src-attr 'none'",
    `style-src ${own} 'unsafe-inline'`,
    `img-src ${own} data: blob:`,
    `font-src ${own}`,
    `media-src ${own}`,
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "webrtc 'block'",
    `frame-ancestors ${own}`,
  ].join("; ");
}

/**
 * Serves the files of the extensions installed. An address that names no
 * extension, a file of a kind not served, the manifest, or a file a link
 * leads out of its folder: all are a 404, and nothing tells them apart.
 */
export function registerExtensionFiles(
  app: FastifyInstance,
  deps: { extensions: Extensions; publicUrl: string },
): void {
  const policy = extensionPolicy(deps.publicUrl);
  const { dir } = deps.extensions;
  const known = new Set(deps.extensions.installed.map((item) => item.id));
  app.get<{ Params: { id: string; "*": string } }>(
    `${EXTENSIONS_PATH}/:id/*`,
    declaredRoute({ exception: "page" }),
    async (request, reply) => {
      const { id } = request.params;
      const path = request.params["*"];
      const type = extensionFileType(path);
      const file =
        dir !== null &&
        known.has(id) &&
        // A kind served is also a plain name: no hidden file, no climb.
        type !== undefined &&
        path !== EXTENSION_MANIFEST
          ? await fileWithin(join(dir, id), path)
          : undefined;
      if (!file || type === undefined) {
        return reply.code(404).send(publicErrorBody(404));
      }
      const etag = `"${String(file.size)}-${String(Math.trunc(file.changed))}"`;
      reply
        .header("Content-Security-Policy", policy)
        // Browsers that know frame-ancestors ignore this one.
        .header("X-Frame-Options", "SAMEORIGIN")
        .header("Referrer-Policy", "no-referrer")
        // A page without an origin asks for its own modules and fonts as
        // a stranger would. Nothing here is kept from anyone.
        .header("Access-Control-Allow-Origin", "*")
        // The operator may replace a file: it is asked again each time.
        .header("Cache-Control", "no-cache")
        .header("ETag", etag);
      if (request.headers["if-none-match"] === etag) {
        return reply.code(304).send();
      }
      return reply
        .header("Content-Type", type)
        .header("Content-Length", file.size)
        .send(createReadStream(file.path));
    },
  );
}
