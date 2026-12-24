/**
 * Every service that stays up says whether it is well. Some versions of
 * Compose fail `up --wait` on one that has no check, however well it runs:
 * an install by scripts/install.sh then ends as if it had failed.
 * And none leaves a copy of its memory on the host when it crashes.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");

/** Each service a Compose file defines, with its lines. */
function services(text) {
  const found = new Map();
  let lines = null;
  let inside = false;
  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) inside = line.startsWith("services:");
    const name = inside && /^ {2}([a-z0-9-]+):/.exec(line)?.[1];
    if (name) {
      lines = [];
      found.set(name, lines);
    } else if (inside) lines?.push(line);
  }
  return found;
}

/** The services a file keeps up without a check that runs. */
function unchecked(text) {
  return [...services(text)]
    .filter(([, lines]) => lines.includes("    restart: unless-stopped"))
    .filter(([, lines]) => {
      const at = lines.indexOf("    healthcheck:");
      return at === -1 || !/^ {6}test:/.test(lines[at + 1] ?? "");
    })
    .map(([name]) => name);
}

/** The services a file starts that may leave a core file. */
function dumping(text) {
  return [...services(text)]
    .filter(([, lines]) => lines.some((line) => /^ {4}restart:/.test(line)))
    .filter(([, lines]) => {
      const at = lines.findIndex((line) => line.startsWith("    ulimits:"));
      return (
        lines[at] !== "    ulimits: *no-core-file" &&
        lines[at + 1] !== "      core: 0"
      );
    })
    .map(([name]) => name);
}

describe("the stack's services", () => {
  it("tells a service with a check from one without, or with it off", () => {
    const service = (name, check) =>
      `  ${name}:\n    restart: unless-stopped\n${check}`;
    const test = '    healthcheck:\n      test: ["CMD", "true"]\n';
    const off = "    healthcheck:\n      disable: true\n";
    const text = `services:\n${service("well", test)}${service("off", off)}${service("none", "")}  once:\n    restart: "no"\nvolumes:\n  kept:\n`;
    assert.deepEqual(unchecked(text), ["off", "none"]);
  });

  it("each have a check while they stay up", async () => {
    for (const name of [
      "compose.yml",
      "compose.s3.yml",
      "compose.managed.yml",
      "compose.demo.yml",
      "compose.try.yml",
    ]) {
      const text = await readFile(join(root, "docker", name), "utf8");
      assert.notEqual(services(text).size, 0, name);
      assert.deepEqual(unchecked(text), [], name);
    }
  });

  it("tells a service that may leave a core file", () => {
    const text = `services:
  shared:
    restart: "no"
    ulimits: *no-core-file
  own:
    restart: unless-stopped
    ulimits:
      core: 0
  other:
    restart: unless-stopped
    ulimits:
      nofile: 1024
  none:
    restart: unless-stopped
  added-to:
    environment:
      A: b
`;
    assert.deepEqual(dumping(text), ["other", "none"]);
  });

  it("leave no copy of their memory when they crash", async () => {
    for (const name of [
      "compose.yml",
      "compose.s3.yml",
      "compose.managed.yml",
      "compose.demo.yml",
      "compose.try.yml",
    ]) {
      const text = await readFile(join(root, "docker", name), "utf8");
      assert.notEqual(services(text).size, 0, name);
      if (text.includes("*no-core-file")) {
        assert.match(text, /^x-ulimits: &no-core-file\n {2}core: 0$/m, name);
      }
      assert.deepEqual(dumping(text), [], name);
    }
  });
});
