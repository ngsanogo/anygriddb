import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  folderPrefix,
  localFolder,
  removeLeftFolders,
} from "./local-folder.js";

describe("working folders left by a process", () => {
  let root = "";
  let before: string | undefined;

  beforeEach(async () => {
    before = process.env.TMPDIR;
    root = await mkdtemp(join(tmpdir(), "folders-root-"));
    process.env.TMPDIR = root;
  });
  afterEach(async () => {
    if (before === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = before;
    await rm(root, { recursive: true, force: true });
  });

  /** The id of a process that has ended. */
  const ended = () =>
    new Promise<number>((resolve, reject) => {
      const child = spawn(process.execPath, ["-e", ""]);
      const pid = child.pid;
      child.once("error", reject);
      child.once("exit", () => {
        if (pid === undefined) reject(new Error("no process"));
        else resolve(pid);
      });
    });

  it("removes those of a process that is gone, whatever their age", async () => {
    const pid = await ended();
    const gone = join(root, `tableurdb-import-${String(pid)}.0a1b2c3d-x1`);
    // A version before this one left folders without a mark.
    const unmarked = join(root, "tableurdb-parse-AbC123");
    // The process's id again, after a restart: another word.
    const restarted = join(
      root,
      `tableurdb-export-${String(process.pid)}.ffffffff-x2`,
    );
    // One named after the product's former name, before 0.32.0.
    const former = join(root, `anygriddb-import-${String(pid)}.0a1b2c3d-x4`);
    for (const path of [gone, unmarked, restarted, former]) {
      await mkdir(path);
      await writeFile(join(path, "upload"), "x");
    }
    expect(await removeLeftFolders()).toBe(4);
    expect(await readdir(root)).toEqual([]);
  });

  it("keeps its own, those of a process that runs, and anything else", async () => {
    const own = await localFolder("snapshot");
    const parse = await mkdtemp(folderPrefix("parse"));
    // The test's runner is a process that runs.
    const beside = join(
      root,
      `tableurdb-upload-${String(process.ppid)}.0a1b2c3d-x3`,
    );
    const other = join(root, "someone-else");
    for (const path of [beside, other]) await mkdir(path);
    expect(await removeLeftFolders()).toBe(0);
    expect((await readdir(root)).sort()).toEqual(
      [
        basename(own.path),
        basename(parse),
        basename(beside),
        "someone-else",
      ].sort(),
    );
    await own.remove();
    expect(await readdir(root)).not.toContain(basename(own.path));
  });
});
