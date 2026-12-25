import {
  EXTENSION_FILE_BYTES,
  EXTENSION_MANIFEST,
  extensionFileType,
  MAX_EXTENSIONS,
} from "@tableurdb/core";
import Fastify from "fastify";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  symlink,
  truncate,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  extensionPolicy,
  readExtensions,
  registerExtensionFiles,
} from "./extensions.js";

const ORIGIN = "https://grid.example.org:4000";

let dir: string;
let outside: string;

/** A folder of the operator's, with the files given by their paths. */
async function folder(name: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    const file = join(dir, name, path);
    await mkdir(join(file, ".."), { recursive: true });
    await writeFile(file, text);
  }
}

const manifest = (more: Record<string, unknown> = {}) =>
  JSON.stringify({ name: "Gauge", version: "1.2.0", ...more });

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "extensions-"));
  outside = await mkdtemp(join(tmpdir(), "outside-"));
  await writeFile(join(outside, "secret.js"), "outside();");
  await folder("gauge", {
    "extension.json": manifest({ reads: "rows" }),
    "index.html": "<!doctype html><title>Gauge</title>",
    "lib/gauge.js": "draw();",
    "style.css": "body { margin: 0 }",
    ".env": "KEY=1",
    "notes.md": "# notes",
    // A folder named as a script is.
    "pack.js/inner.txt": "inside",
    // The manifest again, as a file system that knows no case would
    // answer for it.
    "Extension.json": manifest({ reads: "rows" }),
    "closed.js": "closed();",
  });
  // A file copied in by another account, which the instance may not read.
  await chmod(join(dir, "gauge", "closed.js"), 0o000);
  await folder("closed-entry", {
    "extension.json": manifest(),
    "index.html": "<p>",
  });
  await chmod(join(dir, "closed-entry", "index.html"), 0o000);
  await symlink(join(outside, "secret.js"), join(dir, "gauge", "leak.js"));
  await symlink(outside, join(dir, "gauge", "out"));
  await writeFile(join(dir, "gauge", "huge.js"), "");
  await truncate(join(dir, "gauge", "huge.js"), EXTENSION_FILE_BYTES + 1);
  await folder("Bad_Name", { "extension.json": manifest() });
  await folder("no-manifest", { "index.html": "<p>" });
  await folder("not-json", { "extension.json": "{", "index.html": "<p>" });
  await folder("unknown-word", {
    "extension.json": manifest({ writes: "rows" }),
    "index.html": "<p>",
  });
  await folder("no-entry", { "extension.json": manifest() });
  // A description of its own, valid, and far too long to be one.
  await folder("too-long", {
    "extension.json": `${manifest()}${" ".repeat(70_000)}`,
    "index.html": "<p>",
  });
  await folder("entry-out", {
    "extension.json": manifest({ entry: "page.html" }),
  });
  await symlink(
    join(outside, "secret.js"),
    join(dir, "entry-out", "page.html"),
  );
  await writeFile(join(dir, "a-file"), "not a folder");
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
});

describe("the operator's folder of extensions", () => {
  it("holds none when the instance names no folder, or one that is not there", async () => {
    expect(await readExtensions(undefined)).toEqual({
      dir: null,
      unread: false,
      installed: [],
      refused: [],
    });
    // Named and not there: none, and said, for a mount that was forgotten.
    expect(await readExtensions(join(dir, "nowhere"))).toEqual({
      dir: join(dir, "nowhere"),
      unread: true,
      installed: [],
      refused: [],
    });
    expect((await readExtensions(dir)).unread).toBe(false);
  });

  it("takes each folder that says what it is, and names the others with their reason", async () => {
    const read = await readExtensions(dir);
    expect(read.installed).toEqual([
      {
        id: "gauge",
        name: "Gauge",
        version: "1.2.0",
        entry: "index.html",
        reads: "rows",
        options: [],
      },
    ]);
    expect(read.refused).toEqual([
      { folder: "Bad_Name", reason: "name" },
      { folder: "closed-entry", reason: "entry_missing" },
      { folder: "entry-out", reason: "entry_missing" },
      { folder: "no-entry", reason: "entry_missing" },
      { folder: "no-manifest", reason: "manifest_missing" },
      { folder: "not-json", reason: "manifest_refused" },
      { folder: "too-long", reason: "manifest_refused" },
      { folder: "unknown-word", reason: "manifest_refused" },
    ]);
  });

  it("takes a folder reached by a link, and serves its files from where they are", async () => {
    const kept = await mkdtemp(join(tmpdir(), "kept-"));
    const linked = await mkdtemp(join(tmpdir(), "linked-"));
    try {
      await mkdir(join(kept, "gauge"));
      await writeFile(join(kept, "gauge", "extension.json"), manifest());
      await writeFile(join(kept, "gauge", "index.html"), "<p>linked</p>");
      await symlink(join(kept, "gauge"), join(linked, "gauge"));
      // A link that leads to a file is no folder, and is not named.
      await symlink(join(kept, "gauge", "index.html"), join(linked, "a-page"));
      const read = await readExtensions(linked);
      expect(read.installed.map((item) => item.id)).toEqual(["gauge"]);
      expect(read.refused).toEqual([]);
      const app = Fastify();
      registerExtensionFiles(app, { extensions: read, publicUrl: ORIGIN });
      await app.ready();
      const page = await app.inject({
        method: "GET",
        url: "/extensions/gauge/index.html",
      });
      expect(page.statusCode).toBe(200);
      expect(page.body).toBe("<p>linked</p>");
    } finally {
      await rm(kept, { recursive: true, force: true });
      await rm(linked, { recursive: true, force: true });
    }
  });

  it("keeps the first of too many, by their names", async () => {
    const many = await mkdtemp(join(tmpdir(), "many-"));
    try {
      for (let n = 0; n <= MAX_EXTENSIONS; n += 1) {
        const name = join(many, `e${String(n).padStart(3, "0")}`);
        await mkdir(name);
        await writeFile(join(name, "extension.json"), manifest());
        await writeFile(join(name, "index.html"), "<p>");
      }
      const read = await readExtensions(many);
      expect(read.installed).toHaveLength(MAX_EXTENSIONS);
      expect(read.refused).toEqual([
        {
          folder: `e${String(MAX_EXTENSIONS).padStart(3, "0")}`,
          reason: "too_many",
        },
      ]);
    } finally {
      await rm(many, { recursive: true, force: true });
    }
  });
});

describe("the example extension of the repository", () => {
  it("is one, whose every file is of a kind served", async () => {
    const examples = fileURLToPath(
      new URL("../../../integrations/extensions", import.meta.url),
    );
    const read = await readExtensions(examples);
    expect(read.refused).toEqual([]);
    expect(read.installed.map((item) => item.id)).toEqual(["row-cards"]);
    const files = (await readdir(join(examples, "row-cards"))).filter(
      (name) => name !== EXTENSION_MANIFEST,
    );
    expect(files).toContain("index.html");
    for (const name of files) {
      expect(extensionFileType(name), name).toBeTypeOf("string");
    }
  });
});

describe("what a page of an extension may do", () => {
  const policy = extensionPolicy(`${ORIGIN}/`);
  const directive = (name: string) =>
    policy.split("; ").find((part) => part.split(" ")[0] === name);

  it("has no origin, and so no session", () => {
    expect(directive("sandbox")).toBe("sandbox allow-scripts");
  });

  it("loads its scripts from the instance, none written in the page", () => {
    expect(directive("script-src")).toBe(`script-src 'self' ${ORIGIN}`);
    expect(directive("script-src-attr")).toBe("script-src-attr 'none'");
    expect(directive("default-src")).toBe("default-src 'none'");
  });

  it("closes the ordinary ways to send what it is given", () => {
    expect(directive("connect-src")).toBe("connect-src 'none'");
    expect(directive("form-action")).toBe("form-action 'none'");
    expect(directive("webrtc")).toBe("webrtc 'block'");
    expect(directive("base-uri")).toBe("base-uri 'none'");
    expect(directive("img-src")).toBe(`img-src 'self' ${ORIGIN} data: blob:`);
    // No directive names another host, a scheme whole, or everything.
    expect(policy).not.toMatch(
      /\*|https:(?!\/\/grid\.example\.org)|unsafe-eval/,
    );
  });

  it("is drawn by the instance's pages alone", () => {
    expect(directive("frame-ancestors")).toBe(
      `frame-ancestors 'self' ${ORIGIN}`,
    );
  });
});

describe("the files of an extension", () => {
  async function server() {
    const app = Fastify();
    registerExtensionFiles(app, {
      extensions: await readExtensions(dir),
      publicUrl: ORIGIN,
    });
    await app.ready();
    return (path: string, headers: Record<string, string> = {}) =>
      app.inject({ method: "GET", url: path, headers });
  }

  it("go out as their kind, with the page's policy", async () => {
    const get = await server();
    const page = await get("/extensions/gauge/index.html");
    expect(page.statusCode).toBe(200);
    expect(page.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(page.headers["content-security-policy"]).toBe(
      extensionPolicy(ORIGIN),
    );
    expect(page.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(page.headers["cache-control"]).toBe("no-cache");
    expect(page.headers["access-control-allow-origin"]).toBe("*");
    expect(page.body).toContain("<title>Gauge</title>");
    const script = await get("/extensions/gauge/lib/gauge.js");
    expect(script.statusCode).toBe(200);
    expect(script.headers["content-type"]).toBe(
      "text/javascript; charset=utf-8",
    );
    expect(script.body).toBe("draw();");
    // No length is announced for a file its operator may be writing again.
    expect(script.headers["content-length"]).toBeUndefined();
  });

  it("are not sent again to a browser that holds them, until they change", async () => {
    const get = await server();
    const first = await get("/extensions/gauge/style.css");
    const etag = String(first.headers.etag);
    expect(etag).toMatch(/^"\d+-\d+"$/);
    const again = await get("/extensions/gauge/style.css", {
      "if-none-match": etag,
    });
    expect(again.statusCode).toBe(304);
    expect(again.body).toBe("");
    const later = new Date(Date.now() + 60_000);
    await utimes(join(dir, "gauge", "style.css"), later, later);
    const changed = await get("/extensions/gauge/style.css", {
      "if-none-match": etag,
    });
    expect(changed.statusCode).toBe(200);
  });

  it.each([
    ["an extension that is not installed", "/extensions/other/index.html"],
    ["a folder left out", "/extensions/no-manifest/index.html"],
    ["the manifest", "/extensions/gauge/extension.json"],
    ["the manifest in another case", "/extensions/gauge/Extension.json"],
    ["a file the instance may not read", "/extensions/gauge/closed.js"],
    ["a hidden file", "/extensions/gauge/.env"],
    ["a kind not served", "/extensions/gauge/notes.md"],
    ["a file that is not there", "/extensions/gauge/missing.js"],
    ["a folder", "/extensions/gauge/lib"],
    ["a folder named as a file is", "/extensions/gauge/pack.js"],
    ["a path that climbs", "/extensions/gauge/../no-manifest/index.html"],
    ["a climb, encoded", "/extensions/gauge/..%2f..%2foutside/secret.js"],
    ["a climb, encoded twice", "/extensions/gauge/%252e%252e/a-file.js"],
    ["a link that leads out", "/extensions/gauge/leak.js"],
    ["a folder that leads out", "/extensions/gauge/out/secret.js"],
    ["a file too large", "/extensions/gauge/huge.js"],
    ["the folder itself", "/extensions/gauge/"],
  ])("answer nothing for %s", async (_what, path) => {
    const get = await server();
    const answer = await get(path);
    expect(answer.statusCode).toBe(404);
    expect(answer.body).not.toContain("outside()");
  });
});
