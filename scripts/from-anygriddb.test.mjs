/**
 * What an install made under the product's former name runs once
 * (scripts/from-anygriddb.sh, ADR 0222): its stack keeps the volumes that
 * hold its data, and its settings their values.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const script = join(root, "scripts", "from-anygriddb.sh");

const dirs = [];
afterEach(() =>
  Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  ),
);

/** A folder holding `env` as its .env, and the script run on it. */
async function install(env) {
  const dir = await mkdtemp(join(tmpdir(), "tdb-former-"));
  dirs.push(dir);
  if (env !== undefined) await writeFile(join(dir, ".env"), env);
  return {
    dir,
    run: () => spawnSync(script, [dir], { encoding: "utf8" }),
    env: () => readFile(join(dir, ".env"), "utf8"),
  };
}

describe("an install made before 0.32.0", () => {
  it("keeps its stack's name and its settings' values", async () => {
    const former = [
      "POSTGRES_PASSWORD='a$b #c'",
      "ANYGRIDDB_SOURCES_ALLOWED_HOSTS=db.example.org,10.0.0.0/8",
      "# ANYGRIDDB_TRUSTED_PROXIES=172.18.0.0/16",
      "export ANYGRIDDB_PROXY_ALLOW_PLAINTEXT=true",
      "PUBLIC_URL=https://grid.example.org",
    ].join("\n");
    const { dir, run, env } = await install(former);
    const { status, stdout, stderr } = run();
    assert.equal(status, 0, stderr);
    const lines = (await env()).split("\n");
    assert.deepEqual(lines.slice(0, 5), [
      "POSTGRES_PASSWORD='a$b #c'",
      "TABLEURDB_SOURCES_ALLOWED_HOSTS=db.example.org,10.0.0.0/8",
      "# TABLEURDB_TRUSTED_PROXIES=172.18.0.0/16",
      "export TABLEURDB_PROXY_ALLOW_PLAINTEXT=true",
      "PUBLIC_URL=https://grid.example.org",
    ]);
    assert.ok(lines.includes("COMPOSE_PROJECT_NAME=anygriddb"));
    // What it held before is beside it, and both are their owner's alone.
    assert.equal(
      await readFile(join(dir, ".env.before-tableurdb"), "utf8"),
      former,
    );
    for (const name of [".env", ".env.before-tableurdb"]) {
      assert.equal((await stat(join(dir, name))).mode & 0o777, 0o600, name);
    }
    // It says which settings, never what they hold.
    assert.match(stdout, /TABLEURDB_SOURCES_ALLOWED_HOSTS/);
    assert.doesNotMatch(stdout + stderr, /example\.org|a\$b/);
    assert.deepEqual((await readdir(dir)).sort(), [
      ".env",
      ".env.before-tableurdb",
    ]);
  });

  it("changes nothing when run again", async () => {
    const { run, env } = await install("ANYGRIDDB_SOURCES_ALLOWED_HOSTS=\n");
    assert.equal(run().status, 0);
    const once = await env();
    const again = run();
    assert.equal(again.status, 0);
    assert.match(again.stdout, /nothing was changed/);
    assert.equal(await env(), once);
  });

  it("keeps the project a stack was already given", async () => {
    const { run, env } = await install("COMPOSE_PROJECT_NAME=grid\n");
    assert.equal(run().status, 0);
    assert.equal(await env(), "COMPOSE_PROJECT_NAME=grid\n");
  });

  it("leaves a setting given under both names to the operator", async () => {
    const both =
      "COMPOSE_PROJECT_NAME=anygriddb\nANYGRIDDB_TRUSTED_PROXIES=10.0.0.1\nTABLEURDB_TRUSTED_PROXIES=10.0.0.2\n";
    const { run, env } = await install(both);
    const { status, stderr } = run();
    assert.equal(status, 0);
    assert.match(stderr, /Both ANYGRIDDB_TRUSTED_PROXIES/);
    assert.equal(await env(), both);
  });

  it("refuses a folder without a .env", async () => {
    const { dir, run } = await install();
    const { status, stderr } = run();
    assert.equal(status, 1);
    assert.match(stderr, /nothing was changed/);
    assert.deepEqual(await readdir(dir), []);
  });
});
