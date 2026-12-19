import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const script = join(root, "scripts", "upgrade-postgres.sh");

/**
 * A `docker` that notes each call, whose new volume is the folder `$NEW`:
 * what the script runs on it runs here. `$FAIL` names a call that fails.
 */
const FAKE_DOCKER = `#!/bin/sh
echo "$*" >>"$CALLS"
if [ -n "$FAIL" ]; then case "$*" in *"$FAIL"*) cat >/dev/null; exit 1 ;; esac; fi
case " $* " in
  *" -f - config "*)
    cat >/dev/null
    echo '{"services":{"env":{"environment":{'
    printf '"POSTGRES_USER": "grid",\\n"POSTGRES_DB": "sheets"\\n}}}}\\n' ;;
  *" cat /old/PG_VERSION "*) echo 17 ;;
  *"_postgres_18:/new"*) for last; do :; done; sh -c "$(echo "$last" | sed "s|/new|$NEW|g")" ;;
  *" config --services "*) echo app ;;
  *" config "*) echo 'name: fake' ;;
  *" up -d --wait db "*) mkdir -p "$NEW/18/docker" && echo 18 >"$NEW/18/docker/PG_VERSION" ;;
  *"select rolname"*) echo postgres ;;
  *" pg_dump "*) echo dump ;;
  *" pg_restore "* | *" exec -T db sh "*) cat >/dev/null ;;
esac
exit 0
`;

describe("the move to PostgreSQL 18", () => {
  const made = [];
  after(() =>
    Promise.all(made.map((dir) => rm(dir, { recursive: true, force: true }))),
  );

  async function stack() {
    const dir = await mkdtemp(join(tmpdir(), "ag-pg18-"));
    made.push(dir);
    const fresh = join(dir, "new");
    await Promise.all([mkdir(join(dir, "bin")), mkdir(fresh)]);
    await writeFile(join(dir, "bin", "docker"), FAKE_DOCKER);
    await chmod(join(dir, "bin", "docker"), 0o755);
    await writeFile(
      join(dir, ".env"),
      "POSTGRES_USER=grid\nPOSTGRES_DB=sheets\n",
    );
    const calls = join(dir, "calls");
    const move = async (fail = "") => {
      await writeFile(calls, "");
      const ended = await exec(script, [], {
        env: {
          ...process.env,
          PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
          ENV_FILE: join(dir, ".env"),
          BACKUP_DIR: join(dir, "backups"),
          NEW: fresh,
          CALLS: calls,
          FAIL: fail,
        },
      }).then(
        ({ stdout }) => ({ code: 0, said: stdout }),
        ({ code, stdout, stderr }) => ({ code, said: stdout + stderr }),
      );
      return { ...ended, calls: await readFile(calls, "utf8") };
    };
    return {
      move,
      held: () => readdir(fresh),
      dumps: () => readdir(join(dir, "backups")),
      holds: (name) => writeFile(join(fresh, name), ""),
      cluster: () => mkdir(join(fresh, "18", "docker"), { recursive: true }),
      version: () =>
        writeFile(join(fresh, "18", "docker", "PG_VERSION"), "18\n"),
    };
  }

  it("marks the new volume before its cluster is made, and takes the mark away once it holds everything", async () => {
    const { move, held, dumps } = await stack();
    const { code, said, calls } = await move();
    assert.equal(code, 0, said);
    const at = [
      calls.indexOf(": >/new/.ag-moving"),
      calls.indexOf("up -d --wait db"),
      calls.lastIndexOf("pg_restore"),
      calls.indexOf("rm /new/.ag-moving"),
    ];
    assert.ok(!at.includes(-1), calls);
    assert.deepEqual(
      at,
      at.toSorted((a, b) => a - b),
    );
    assert.deepEqual(await held(), ["18"]);
    assert.equal((await dumps()).length, 1);
  });

  it("leaves the mark, stops the database and says nothing is lost when the restore fails", async () => {
    const { move, held, dumps } = await stack();
    const { code, said, calls } = await move("pg_restore");
    assert.equal(code, 1);
    assert.match(said, /Nothing\nis lost: .* in volume fake_postgres_data/);
    assert.match(calls, /stop db\n$/);
    assert.doesNotMatch(calls, /rm \/new\/\.ag-moving/);
    assert.deepEqual((await held()).sort(), [".ag-moving", "18"]);
    assert.deepEqual(await dumps(), []);
  });

  it("starts over after a move that stopped midway", async () => {
    const { move, held } = await stack();
    assert.equal((await move("pg_restore")).code, 1);
    const again = await move();
    assert.equal(again.code, 0, again.said);
    assert.match(again.said, /An earlier move stopped midway/);
    assert.ok(
      again.calls.indexOf("rm -rf /new/18") <
        again.calls.indexOf("up -d --wait db"),
    );
    assert.deepEqual(await held(), ["18"]);
  });

  it("touches nothing of a whole PostgreSQL 18 cluster", async () => {
    const { move, held, cluster, version } = await stack();
    await cluster();
    await version();
    const { code, said, calls } = await move();
    assert.equal(code, 1);
    assert.match(said, /already holds a PostgreSQL 18 cluster: nothing done/);
    assert.doesNotMatch(calls, / stop | rm -rf /);
    assert.deepEqual(await held(), ["18"]);
  });
});
