import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * This process's mark on the folders it makes: its id, and a word of its
 * own, since a container's process takes the same id each time it starts.
 */
const OWNER = `${String(process.pid)}.${randomBytes(4).toString("hex")}`;

type Purpose = "upload" | "import" | "export" | "snapshot" | "parse";

/**
 * A folder made by a process, by its purpose and its process's mark. Under
 * the product's former name too: what a version before 0.32.0 left behind.
 */
const MARKED =
  /^(?:tableurdb|anygriddb)-(?:upload|import|export|snapshot|parse)-(\d+)\.([0-9a-f]{8})-/;

/** One made by a version that did not mark them, whose process is gone. */
const UNMARKED =
  /^(?:tableurdb|anygriddb)-(?:upload|import|export|snapshot|parse)-/;

/** Where a folder for `purpose` is made: the prefix `mkdtemp` completes. */
export function folderPrefix(purpose: Purpose): string {
  return join(tmpdir(), `tableurdb-${purpose}-${OWNER}-`);
}

/**
 * A folder of the system's temporary space for one file on its way in or
 * out (an upload, an export, a snapshot), removed with what it holds.
 * The file is written there as it comes, never held in memory whole.
 */
export async function localFolder(
  purpose: Exclude<Purpose, "parse">,
): Promise<{ path: string; remove: () => Promise<void> }> {
  const path = await mkdtemp(folderPrefix(purpose));
  return { path, remove: () => rm(path, { recursive: true, force: true }) };
}

/** Whether a process of this machine runs under `pid`. */
function running(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // There, but another user's.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Removes the working folders of a process that is gone: one that stopped
 * part way, killed or out of memory, removed none of its own. A folder of
 * this process, or of another that runs beside it, stays, however old: an
 * import reads its file for as long as it takes.
 */
export async function removeLeftFolders(): Promise<number> {
  const root = tmpdir();
  let removed = 0;
  for (const name of await readdir(root)) {
    const marked = MARKED.exec(name);
    if (marked) {
      const pid = Number(marked[1]);
      if (`${String(pid)}.${marked[2] ?? ""}` === OWNER) continue;
      if (pid !== process.pid && running(pid)) continue;
    } else if (!UNMARKED.test(name)) {
      continue;
    }
    await rm(join(root, name), { recursive: true, force: true });
    removed += 1;
  }
  return removed;
}
