/**
 * An extension (ADR 0240): a page its operator installed in a folder of
 * the instance, drawn on a dashboard inside a frame that has no origin.
 * This module is what the server, the page that hosts the frame, and the
 * documentation agree on: the manifest, the names of files, the messages.
 */
import { z } from "zod";
import { ceilingOf } from "./limits";
import { labelSchema } from "./names";
import { rowIdSchema } from "./schemas";

/** An extension's folder, which is its name in addresses and in a widget. */
export const EXTENSION_ID = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
export const extensionIdSchema = z.string().regex(EXTENSION_ID);

/** The file of the folder that says what the extension is. */
export const EXTENSION_MANIFEST = "extension.json";

/** The extensions an instance holds, at most. */
export const MAX_EXTENSIONS = ceilingOf("extensions.installed");
/** The size of one file of an extension, at most. */
export const EXTENSION_FILE_BYTES = ceilingOf("extension.file_bytes");
/** The rows a widget gives its extension, at most. */
export const EXTENSION_ROWS = ceilingOf("extension.rows");

/**
 * What a widget gives the extension it draws: `nothing` but its own
 * settings, or the `rows` of the view its widget names, as the person
 * looking at the dashboard may read them.
 */
export const EXTENSION_READS = ["nothing", "rows"] as const;
export type ExtensionReads = (typeof EXTENSION_READS)[number];

/**
 * A file an extension holds, as its address names it under the
 * extension's own: folders and a name of plain characters, none hidden,
 * none that climbs.
 */
const SEGMENT = "[A-Za-z0-9][A-Za-z0-9_-]*(?:\\.[A-Za-z0-9_-]+)*";
export const EXTENSION_FILE = new RegExp(
  `^(?:${SEGMENT}/){0,5}${SEGMENT}\\.([a-z0-9]+)$`,
);

/**
 * The kinds of file an extension is served, by their ending, each with
 * the one type it goes out as: nothing is guessed from what it holds.
 */
export const EXTENSION_FILE_TYPES = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  woff2: "font/woff2",
} as const satisfies Record<string, string>;

/** The type a file of an extension goes out as; none for one not served. */
export function extensionFileType(path: string): string | undefined {
  const ending = EXTENSION_FILE.exec(path)?.[1];
  return ending !== undefined && Object.hasOwn(EXTENSION_FILE_TYPES, ending)
    ? EXTENSION_FILE_TYPES[ending as keyof typeof EXTENSION_FILE_TYPES]
    : undefined;
}

/** An option's name, in the manifest and in what the page is told. */
export const EXTENSION_OPTION_KEY = /^[a-z][a-z0-9_]{0,39}$/;
/** The characters an option's value holds, at most. */
export const EXTENSION_OPTION_CHARS = ceilingOf("extension.option_chars");
/** The options an extension asks for, at most. */
export const MAX_EXTENSION_OPTIONS = ceilingOf("extension.options");

const optionSchema = z
  .object({
    key: z.string().regex(EXTENSION_OPTION_KEY),
    /** What the widget's form calls it. */
    label: labelSchema,
    /** Said under the field, when there is something to say. */
    hint: z.string().trim().max(200).optional(),
  })
  .strict();

/**
 * `extension.json`. Strict: a word the instance does not know is refused
 * rather than left to mean nothing, so that a manifest written for a
 * later version says so on an earlier one.
 */
export const extensionManifestSchema = z
  .object({
    name: labelSchema,
    version: z.string().regex(/^[0-9A-Za-z][0-9A-Za-z.+-]{0,39}$/),
    description: z.string().trim().max(500).optional(),
    /** The page drawn in the frame. */
    entry: z
      .string()
      .regex(EXTENSION_FILE)
      .refine((path) => path.endsWith(".html"))
      .default("index.html"),
    reads: z.enum(EXTENSION_READS).default("nothing"),
    /** Texts whoever places the widget types, given to the page as they are. */
    options: z
      .array(optionSchema)
      .max(MAX_EXTENSION_OPTIONS)
      .default([])
      .refine(
        (options) =>
          new Set(options.map((option) => option.key)).size === options.length,
      ),
  })
  .strict();
export type ExtensionManifest = z.infer<typeof extensionManifestSchema>;

/** An extension as the app is told of it. */
export type InstalledExtension = ExtensionManifest & { id: string };

/** What a widget keeps of its options: those typed, by their names. */
export const extensionOptionsSchema = z
  .record(
    z.string().regex(EXTENSION_OPTION_KEY),
    z.string().max(EXTENSION_OPTION_CHARS),
  )
  .refine((options) => Object.keys(options).length <= MAX_EXTENSION_OPTIONS);

/** Where an extension's files are served. */
export const EXTENSIONS_PATH = "/extensions";

/** The address of a file of an extension, under the instance's own. */
export function extensionFilePath(id: string, file: string): string {
  return `${EXTENSIONS_PATH}/${id}/${file}`;
}

/**
 * The messages between the page of a dashboard and the frame it draws.
 * Each carries `tableurdb`, the version of this exchange: a page written
 * for another one is told nothing it would misread.
 */
export const EXTENSION_PROTOCOL = 1;

/**
 * What the frame's page may say. `ready`, said to the page that draws it
 * with a port, asks for its context, and for its rows when it reads them:
 * nothing is sent before, so that a page still loading misses nothing, and
 * everything after goes through that port. `open` asks, there, to show a
 * row it was given.
 */
export const extensionRequestSchema = z.discriminatedUnion("type", [
  z
    .object({
      tableurdb: z.literal(EXTENSION_PROTOCOL),
      type: z.literal("ready"),
    })
    .strict(),
  z
    .object({
      tableurdb: z.literal(EXTENSION_PROTOCOL),
      type: z.literal("open"),
      rowId: rowIdSchema,
    })
    .strict(),
]);
export type ExtensionRequest = z.infer<typeof extensionRequestSchema>;

/** A field of the rows a frame is given. */
export type ExtensionField = { name: string; label: string; type: string };

/** A row a frame is given: each field's value, and the text a cell shows. */
export type ExtensionRow = {
  id: string;
  cells: Record<string, { value: unknown; text: string }>;
};

/** What the page tells the frame. */
export type ExtensionMessage =
  | {
      tableurdb: typeof EXTENSION_PROTOCOL;
      type: "context";
      extension: { id: string; version: string };
      /** The widget's title. */
      title: string;
      /** The reader's language, as a BCP 47 tag. */
      locale: string;
      theme: "light" | "dark";
      reads: ExtensionReads;
      options: Record<string, string>;
    }
  | {
      tableurdb: typeof EXTENSION_PROTOCOL;
      type: "rows";
      /** The view's fields the reader is shown, in the view's order. */
      fields: ExtensionField[];
      rows: ExtensionRow[];
      /** The view holds more rows than these. */
      more: boolean;
    };
