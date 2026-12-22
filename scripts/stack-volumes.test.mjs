/**
 * Every volume a composition declares is kept by the backup and put back
 * by the restore, or is named here with why it is not. A volume added
 * without its line in both scripts would be left out of every backup, and
 * nothing would say so until the day one is restored. The backups the
 * instance makes itself hold the same volumes: its service has a list of
 * its own, and reads each one where a composition mounts it.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");

/** What the two scripts do not archive, each with its reason. */
const KEPT_ANOTHER_WAY = {
  // The database: the backup holds its dump, which the restore reads.
  postgres_18: "dumped",
  // The cluster of the PostgreSQL before, read once to say so: an
  // operator drops it after the upgrade, and nothing writes to it.
  postgres_data: "left by an upgrade",
  // The services' certificates and the password of the role the
  // application signs in as, made again at each start; the authority
  // that signs the certificates is in `tls_data`.
  service_certs: "made again",
  // The password of the role the backup service reads the database as,
  // made again at each start, like the one above.
  backup_secret: "made again",
  // The backups the instance makes: a backup does not hold the others.
  backups_data: "the backups themselves",
  // A demo's secrets (compose.demo.yml), thrown away with it.
  demo_secrets: "of a demo, which keeps no backup",
};

/** The volumes a Compose file declares, at its top. */
function declaredVolumes(text) {
  const lines = text.split("\n");
  const start = lines.indexOf("volumes:");
  if (start === -1) return [];
  const names = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    const name = /^ {2}([a-z0-9_]+):/.exec(line)?.[1];
    if (name) names.push(name);
  }
  return names;
}

/** The volumes a script archives or puts back: its `volumes` list. */
function listedVolumes(text) {
  return [...text.matchAll(/^\s*volumes\+?=\(([^)]*)\)/gm)]
    .flatMap((match) => (match[1] ?? "").split(/\s+/))
    .filter(Boolean)
    .sort();
}

/**
 * The volumes each loop of a script names itself, word by word, where it
 * does not go through the list; one the store alone brings counts.
 */
function loopedVolumes(text) {
  return [...text.matchAll(/^\s*for volume in ([^;"]+); do/gm)].map((match) =>
    (match[1] ?? "")
      .replace(/\$\{store:\+([a-z0-9_]+)\}/g, "$1")
      .split(/\s+/)
      .filter(Boolean)
      .sort(),
  );
}

/**
 * The volumes the instance's own backups hold: the list of its backup
 * service, where a name may be a constant of the same file.
 */
function serviceVolumes(text) {
  const named = new Map(
    [...text.matchAll(/^const ([A-Z_]+) = "([a-z0-9_]+)";$/gm)].map((match) => [
      match[1],
      match[2],
    ]),
  );
  const list = /^const BACKUP_VOLUMES = \[([^\]]*)\];$/m.exec(text)?.[1];
  assert.notEqual(list, undefined, "the backup service's list was not found");
  return list
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const name = /^"([a-z0-9_]+)"$/.exec(item)?.[1] ?? named.get(item);
      assert.notEqual(name, undefined, `${item} names no volume`);
      return name;
    })
    .sort();
}

/**
 * What a composition gives the backup service to read: each volume, and
 * the name it is mounted under, where the service looks for it.
 */
function mountedToSave(text) {
  return [
    ...text.matchAll(/^\s+- ([a-z0-9_]+):\/source\/([^:\s]+)(:\S*)?$/gm),
  ].map((match) => ({
    volume: match[1],
    under: match[2],
    readOnly: match[3] === ":ro",
  }));
}

describe("the stack's volumes", () => {
  it("reads a file's volumes at its top, and no service's own", () => {
    assert.deepEqual(
      declaredVolumes(
        "services:\n  app:\n    volumes:\n      - files_data:/data\n\nvolumes:\n  # kept\n  files_data:\n  tls_data: {}\n",
      ),
      ["files_data", "tls_data"],
    );
    assert.deepEqual(
      declaredVolumes("services:\n  app:\n    volumes: []\n"),
      [],
    );
  });

  it("reads a script's list, whatever is added to it later", () => {
    assert.deepEqual(
      listedVolumes(
        'volumes=(files_data tls_data)\nif store; then\n  volumes+=(rustfs_data)\nfi\nfor volume in "${volumes[@]}"; do :; done\n',
      ),
      ["files_data", "rustfs_data", "tls_data"],
    );
  });

  it("reads the loops that name their volumes themselves, and not those of the list", () => {
    assert.deepEqual(
      loopedVolumes(
        'for volume in tls_data files_data ${store:+rustfs_data}; do :; done\nfor volume in "${volumes[@]}"; do :; done\n',
      ),
      [["files_data", "rustfs_data", "tls_data"]],
    );
  });

  it("reads the backup service's list, a name given by a constant included", () => {
    assert.deepEqual(
      serviceVolumes(
        'const STORE_VOLUME = "rustfs_data";\nconst OTHER = 3;\nconst BACKUP_VOLUMES = ["tls_data", "files_data", STORE_VOLUME];\n',
      ),
      ["files_data", "rustfs_data", "tls_data"],
    );
    assert.throws(() => serviceVolumes("const VOLUMES = [];\n"), /not found/);
    assert.throws(
      () => serviceVolumes("const BACKUP_VOLUMES = [SOMEWHERE];\n"),
      /SOMEWHERE names no volume/,
    );
  });

  it("reads what a composition mounts for the backup service, and how", () => {
    assert.deepEqual(
      mountedToSave(
        "services:\n  backup:\n    volumes:\n      - files_data:/source/files_data:ro\n      - tls_data:/source/tls\n      - service_certs:/certs:ro\n      - ${BACKUP_SERVICE_DIR:-backups_data}:/backups\n",
      ),
      [
        { volume: "files_data", under: "files_data", readOnly: true },
        { volume: "tls_data", under: "tls", readOnly: false },
      ],
    );
  });

  it("are each in a backup and put back by a restore, or said to be kept another way", async () => {
    const files = (await readdir(join(root, "docker"))).filter((name) =>
      /^compose.*\.yml$/.test(name),
    );
    const declared = new Set();
    for (const name of files) {
      const text = await readFile(join(root, "docker", name), "utf8");
      for (const volume of declaredVolumes(text)) declared.add(volume);
    }
    const saved = listedVolumes(
      await readFile(join(root, "scripts", "backup.sh"), "utf8"),
    );
    const restore = await readFile(join(root, "scripts", "restore.sh"), "utf8");
    assert.deepEqual(listedVolumes(restore), saved);
    // What a restore that stopped left behind is cleared, or put back,
    // volume by volume: the same ones.
    const loops = loopedVolumes(restore);
    assert.notEqual(loops.length, 0);
    for (const loop of loops) assert.deepEqual(loop, saved);
    assert.deepEqual(
      saved.filter((volume) => !declared.has(volume)),
      [],
      "a script names a volume no composition declares",
    );
    assert.deepEqual(
      [...declared].filter((volume) => !saved.includes(volume)).sort(),
      Object.keys(KEPT_ANOTHER_WAY).sort(),
    );
  });

  it("are each in the backups the instance makes itself, read where a composition mounts them", async () => {
    const saved = listedVolumes(
      await readFile(join(root, "scripts", "backup.sh"), "utf8"),
    );
    // The service's own list: a volume it does not name is in no backup
    // it makes, whatever is mounted.
    assert.deepEqual(
      serviceVolumes(
        await readFile(
          join(root, "apps", "api", "src", "backups", "make.ts"),
          "utf8",
        ),
      ),
      saved,
    );
    // And a volume it names is archived only when it finds it, under its
    // name: one no composition mounts would be left out without a word.
    const files = (await readdir(join(root, "docker"))).filter((name) =>
      /^compose.*\.yml$/.test(name),
    );
    const mounted = [];
    for (const name of files) {
      const text = await readFile(join(root, "docker", name), "utf8");
      for (const mount of mountedToSave(text)) {
        assert.equal(mount.under, mount.volume, `${name}: ${mount.volume}`);
        // The service reads, and writes its backups elsewhere.
        assert.equal(mount.readOnly, true, `${name}: ${mount.volume}`);
        mounted.push(mount.volume);
        // Mounted by the composition that brings the volume.
        assert.ok(
          declaredVolumes(text).includes(mount.volume),
          `${name} mounts ${mount.volume} and does not declare it`,
        );
      }
    }
    assert.deepEqual(mounted.sort(), saved);
  });
});
