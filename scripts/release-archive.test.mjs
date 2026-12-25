/**
 * What a release hands an operator (scripts/release-archive.sh): every file
 * the guide names, the image given and nothing to build, and no setting or
 * secret of whoever made it.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const script = join(root, "scripts", "release-archive.sh");
const image = `ghcr.io/tableurdb/tableurdb:9.9.9@sha256:${"a".repeat(64)}`;

/** The Compose files that are not an operator's. */
const NOT_INSTALLED = new Set([
  "compose.demo.yml", // a file of its own (scripts/demo-file.sh)
  "compose.dev.yml",
  "compose.e2e.yml",
  "compose.try.yml",
  "compose.vps.yml",
]);

describe("the archive of a release", () => {
  let dir;
  let install;
  const read = (...path) => readFile(join(install, ...path), "utf8");

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "tableurdb-archive-"));
    const bytes = execFileSync(script, [image], { maxBuffer: 16 * 1024 ** 2 });
    execFileSync("tar", ["-xz", "-C", dir], { input: bytes });
    install = join(dir, "tableurdb");
  });
  after(() => rm(dir, { recursive: true, force: true }));

  it("unpacks into one folder, laid out as the repository is", async () => {
    assert.deepEqual(await readdir(dir), ["tableurdb"]);
    assert.deepEqual((await readdir(install)).sort(), [
      "LICENSE",
      "docker",
      "scripts",
    ]);
  });

  it("holds every Compose file an operator may run", async () => {
    const ours = (await readdir(join(root, "docker"))).filter(
      (name) => /^compose\..*yml$/.test(name) && !NOT_INSTALLED.has(name),
    );
    assert.deepEqual(
      (await readdir(join(install, "docker"))).sort(),
      [".env.example", ...ours].sort(),
    );
  });

  it("runs the image given, and builds nothing", async () => {
    for (const file of await readdir(join(install, "docker"))) {
      const text = await read("docker", file);
      assert.doesNotMatch(text, /^ +build:/m, file);
      assert.doesNotMatch(text, /image: tableurdb:/, file);
    }
    for (const file of ["compose.yml", "compose.managed.yml"]) {
      const text = await read("docker", file);
      assert.equal(text.split(`image: ${image}\n`).length, 2, file);
    }
  });

  it("changes nothing else in them", async () => {
    for (const file of ["compose.yml", "compose.managed.yml"]) {
      const ours = await readFile(join(root, "docker", file), "utf8");
      const theirs = (await read("docker", file)).split("\n");
      const kept = new Set(ours.split("\n"));
      assert.deepEqual(
        theirs.filter((line) => !kept.has(line)).map((line) => line.trim()),
        [`image: ${image}`, "pull_policy: missing"],
        file,
      );
    }
  });

  it("holds each script the guide names, and what these read", async () => {
    const guide = await readFile(join(root, "docs", "operations.md"), "utf8");
    const scripts = await readdir(join(install, "scripts"));
    const named = new Set(
      [...guide.matchAll(/(?<![./\w])scripts\/([a-z-]+\.sh)/g)].map(
        ([, name]) => name,
      ),
    );
    // Those that build need the sources they build.
    named.delete("build-image.sh");
    named.delete("build-native.sh");
    assert.ok(named.has("backup.sh"), "the guide names the backup's script");
    for (const name of named) {
      assert.ok(scripts.includes(name), name);
      const { mode } = await stat(join(install, "scripts", name));
      assert.equal(mode & 0o111, 0o111, `${name} can be run`);
    }
    for (const name of scripts) {
      const text = await read("scripts", name);
      for (const [, other] of text.matchAll(
        /^\. "\$root\/scripts\/([a-z-]+\.sh)"/gm,
      )) {
        assert.ok(scripts.includes(other), `${name} reads ${other}`);
      }
    }
  });

  it("is the same, made again", () => {
    const made = () =>
      execFileSync(script, [image], { maxBuffer: 16 * 1024 ** 2 });
    assert.ok(made().equals(made()));
  });

  it("is not made without an image's name", () => {
    for (const args of [[], [""], ["a b"], ["$(id)"], [image, "more"]]) {
      const { status, stdout } = spawnSync(script, args);
      assert.equal(status, 2, args.join(" "));
      assert.equal(stdout.length, 0);
    }
  });
});
