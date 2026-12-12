import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");

/** A `docker` that says how it was called, and what it was given to read. */
const FAKE_DOCKER = `#!/bin/sh
echo "called: $*"
env
`;

describe("build-image.sh", () => {
  it("builds before docker/.env is filled in, as the guide has it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "build-image-"));
    try {
      await mkdir(join(dir, "scripts"));
      await mkdir(join(dir, "docker"));
      await mkdir(join(dir, "bin"));
      await cp(
        join(root, "scripts", "build-image.sh"),
        join(dir, "scripts", "build-image.sh"),
      );
      await cp(join(root, "package.json"), join(dir, "package.json"));
      const required = new Set();
      for (const name of await readdir(join(root, "docker"))) {
        if (!/^compose.*\.yml$/.test(name)) continue;
        const text = await readFile(join(root, "docker", name), "utf8");
        await writeFile(join(dir, "docker", name), text);
        for (const [, setting] of text.matchAll(/\$\{([A-Z][A-Z0-9_]*):\?/g))
          required.add(setting);
      }
      assert.ok(required.has("POSTGRES_PASSWORD"));
      await writeFile(join(dir, "bin", "docker"), FAKE_DOCKER);
      await chmod(join(dir, "bin", "docker"), 0o755);
      const { stdout } = await exec(
        "bash",
        [join(dir, "scripts", "build-image.sh")],
        {
          env: {
            PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
            GIT_CEILING_DIRECTORIES: tmpdir(),
          },
        },
      );
      assert.match(stdout, /^called: compose -f compose\.yml build$/m);
      const given = new Set(
        stdout.split("\n").map((line) => line.split("=", 1)[0]),
      );
      for (const setting of required) assert.ok(given.has(setting), setting);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
