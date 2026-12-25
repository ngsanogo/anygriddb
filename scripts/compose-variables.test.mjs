import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");

/** The names a Compose file passes to a service, read from its own lines. */
function variablesOf(text, service) {
  const lines = text.split("\n");
  const app = lines.findIndex((line) =>
    new RegExp(`^  ${service}:(?: |$)`).test(line),
  );
  assert.notEqual(app, -1, `no service ${service}`);
  const start = lines.indexOf("    environment:", app);
  assert.notEqual(start, -1, `${service} has no environment`);
  const names = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trimStart().startsWith("#")) continue;
    if (!line.startsWith("      ")) break;
    const name = line.trim().split(":")[0];
    if (name) names.push(name);
  }
  return names.sort();
}

/** The names a Compose file passes to `app`. */
const appVariables = (text) => variablesOf(text, "app");

/** The settings an example file names, set or left commented. */
function settingsOf(text) {
  return [...text.matchAll(/^(?:# )?([A-Z][A-Z0-9_]+)=/gm)].map(
    (match) => match[1],
  );
}

/** What a checkout sets and Compose does not pass on, each for a reason. */
const OUTSIDE_COMPOSE = new Set([
  // The image's own folders, which are volumes there.
  "STORAGE_PATH",
  "TLS_DIR",
  // A folder of the host's, which its own Compose file mounts and names.
  "EXTENSIONS_DIR",
  // Development alone: the product asks an administrator instead (ADR 0140).
  "TABLEURDB_SOURCES_ALLOW_PLAINTEXT",
]);

/** A service's own lines in a Compose file, without its name or comments. */
function serviceLines(text, name) {
  const lines = text.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  assert.notEqual(start, -1, `no service ${name}`);
  const end = lines.findIndex(
    (line, at) => at > start && /^(?: {2}[a-z_-]+:|\S)/.test(line),
  );
  return lines
    .slice(start + 1, end === -1 ? undefined : end)
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
}

/**
 * The arguments a Compose file gives `certs`, read from its flow list, or
 * null when its `certs` gives none.
 */
function certsCommand(text) {
  const lines = text.split("\n");
  const start = lines.indexOf("  certs:");
  if (start === -1) return null;
  const end = lines.findIndex(
    (line, at) => at > start && /^ {2}[a-z_-]+:/.test(line),
  );
  const service = lines.slice(start + 1, end === -1 ? undefined : end);
  const at = service.findIndex((line) => line.startsWith("    command:"));
  if (at === -1) return null;
  const list = service
    .slice(at)
    .join("\n")
    .replace(/^ {4}command:/, "");
  const close = list.indexOf("]");
  return JSON.parse(list.slice(0, close + 1).replace(/,\s*\]$/, "]"));
}

describe("the two ways to run TableurDB under Compose", () => {
  // On a PostgreSQL of one's own the application does what `prepare` does
  // beside the bundled one: it runs the migrations, and takes what they read.
  it("pass it the same variables, those of the migrations included", async () => {
    const [bundled, managed] = await Promise.all(
      ["compose.yml", "compose.managed.yml"].map((file) =>
        readFile(join(root, "docker", file), "utf8"),
      ),
    );
    const prepared = variablesOf(bundled, "prepare");
    assert.ok(prepared.includes("TABLEURDB_ACCEPT_UPGRADE"));
    assert.deepEqual(
      appVariables(managed),
      [...new Set([...appVariables(bundled), ...prepared])].sort(),
    );
  });

  it("pass it every setting the example of a checkout names", async () => {
    const [example, bundled] = await Promise.all(
      [".env.example", "docker/compose.yml"].map((file) =>
        readFile(join(root, file), "utf8"),
      ),
    );
    const passed = new Set(appVariables(bundled));
    assert.deepEqual(
      settingsOf(example).filter(
        (name) => !passed.has(name) && !OUTSIDE_COMPOSE.has(name),
      ),
      [],
    );
    // What is named here and passed all the same is named for nothing.
    for (const name of OUTSIDE_COMPOSE) assert.ok(!passed.has(name), name);
  });

  it("keep the credentials of the tables' owner out of the application", async () => {
    const bundled = await readFile(join(root, "docker", "compose.yml"), "utf8");
    const lines = bundled.split("\n");
    const start = lines.indexOf("  app:");
    const end = lines.findIndex(
      (line, at) => at > start && /^ {2}[a-z_-]+:/.test(line),
    );
    const app = lines.slice(start, end === -1 ? undefined : end).join("\n");
    assert.match(app, /DATABASE_URL: postgres:\/\/tableurdb_app@db:/);
    assert.match(app, /DATABASE_PASSWORD_FILE: \/certs\/app\/db_password/);
    assert.doesNotMatch(app, /POSTGRES_USER|POSTGRES_PASSWORD/);
  });

  it("keep the backups, and the role they are read as, out of the application", async () => {
    const bundled = await readFile(join(root, "docker", "compose.yml"), "utf8");
    const app = serviceLines(bundled, "app");
    assert.doesNotMatch(app, /backup/i);
    const backup = serviceLines(bundled, "backup");
    assert.match(backup, /backup_secret:\/backup-secret:ro/);
    // What it copies, it cannot change.
    for (const volume of ["files_data", "tls_data"]) {
      assert.match(backup, new RegExp(`${volume}:/source/${volume}:ro`));
    }
    assert.doesNotMatch(backup, /AUTH_ENCRYPTION_KEY|POSTGRES_PASSWORD/);
    // The group `certs` opens the authority's sealed key to is its own.
    const group = /BACKUP_GROUP: "(\d+)"/.exec(bundled)?.[1];
    assert.match(backup, new RegExp(`group_add:\n {6}- "${group}"`));
  });

  it("dump the database with the PostgreSQL they run", async () => {
    const [bundled, image] = await Promise.all(
      ["compose.yml", "Dockerfile"].map((file) =>
        readFile(join(root, "docker", file), "utf8"),
      ),
    );
    const served = /image: docker\.io\/library\/postgres:(\d+)$/m.exec(
      serviceLines(bundled, "db"),
    )?.[1];
    assert.ok(served, "the version of compose.yml's db");
    assert.match(image, new RegExp(`^FROM postgres:${served}-\\S+ AS`, "m"));
    assert.ok(image.includes(`/usr/lib/postgresql/${served}/bin/pg_dump`));
    // The scripts read a dump and fill a volume with that image too: an
    // older `pg_restore` calls a newer dump damaged.
    for (const script of ["backup.sh", "restore.sh"]) {
      const text = await readFile(join(root, "scripts", script), "utf8");
      const run = [...text.matchAll(/library\/postgres:(\d+)/g)].map(
        (match) => match[1],
      );
      assert.ok(run.length > 0, `${script} runs no PostgreSQL image`);
      assert.deepEqual([...new Set(run)], [served], script);
    }
  });

  it("give the tables' owner its password apart from its address", async () => {
    const [bundled, secrets] = await Promise.all(
      ["compose.yml", "compose.secrets.yml"].map((file) =>
        readFile(join(root, "docker", file), "utf8"),
      ),
    );
    const lines = bundled.split("\n");
    const start = lines.indexOf("  prepare: &owner-step");
    const end = lines.findIndex(
      (line, at) => at > start && /^ {2}[a-z_-]+:/.test(line),
    );
    const prepare = lines.slice(start, end).join("\n");
    // A "/", "?", "#" or "%" in the password would break the address.
    assert.match(prepare, /DATABASE_URL: postgres:\/\/\$\{POSTGRES_USER\}@db:/);
    assert.match(prepare, /DATABASE_PASSWORD: \$\{POSTGRES_PASSWORD\}/);
    // From files, the address made by the installer carries it, encoded.
    assert.equal(secrets.match(/^ {6}DATABASE_PASSWORD: ""$/gm)?.length, 2);
  });

  it("would see a setting the example names and the file forgets", () => {
    const example = "# Optional. MAIL=x is no setting.\nPORT=\n# HOST=a\n";
    assert.deepEqual(settingsOf(example), ["PORT", "HOST"]);
  });

  it("would see one added to a single file", () => {
    const one =
      "  app:\n    environment:\n      A: a\n      # note\n      B: b\n    volumes:\n";
    const other = "  app:\n    environment:\n      A: a\n    volumes:\n";
    assert.deepEqual(appVariables(one), ["A", "B"]);
    assert.notDeepEqual(appVariables(one), appVariables(other));
  });

  it("keep every argument of certs where an overlay replaces its command", async () => {
    // Compose replaces a list whole: an overlay that gives certs a command
    // repeats the base file's, or loses what it adds. compose.s3.yml lost
    // --application, and 0.7.0 to 0.7.4 never started with it (ADR 0119).
    const base = certsCommand(
      await readFile(join(root, "docker", "compose.yml"), "utf8"),
    );
    assert.ok(base?.includes("--application"), "compose.yml's certs");
    const files = (await readdir(join(root, "docker"))).filter((file) =>
      /^compose\..+\.yml$/.test(file),
    );
    const checked = [];
    for (const file of files) {
      const own = certsCommand(
        await readFile(join(root, "docker", file), "utf8"),
      );
      if (!own) continue;
      assert.deepEqual(own.slice(0, base.length), base, file);
      checked.push(file);
    }
    assert.ok(checked.includes("compose.s3.yml"), "compose.s3.yml is read");
  });

  it("would see an argument an overlay lost", () => {
    const base =
      '  certs:\n    command:\n      [\n        "tls",\n        "--application",\n      ]\n  db:\n    command: ["x"]\n';
    const lost = '  certs:\n    command: ["tls"]\n';
    const none = '  certs:\n    image: x\n  db:\n    command: ["x"]\n';
    assert.deepEqual(certsCommand(base), ["tls", "--application"]);
    assert.notDeepEqual(certsCommand(lost), certsCommand(base));
    assert.equal(certsCommand(none), null);
  });
});
