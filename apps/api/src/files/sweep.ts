import type { Database } from "@anygriddb/db";
import {
  ALONE_BEFORE_SWEEP_MS,
  readStanding,
  signStore,
  type Standing,
} from "./marks.js";
import type { FileEntry, FileStore } from "./store.js";

/** Writes store a file before the row that names it: a day covers them all. */
const SWEEP_GRACE_MS = 24 * 60 * 60 * 1000;
const BATCH = 500;

const ATTACHMENT = /^att/;
const EXPORT = /^exports\//;
const STAGED = /^staged\//;
const RESTORE_POINT = /^restore-points\//;

/** The keys of `keys` that a row still names. */
async function referenced(
  db: Database,
  keys: readonly string[],
): Promise<Set<string>> {
  const found = new Set<string>();
  const attachments = keys.filter((key) => ATTACHMENT.test(key));
  if (attachments.length > 0) {
    const rows = await db
      .selectFrom("attachments")
      .select(["key", "thumbKey"])
      .where((eb) =>
        eb.or([
          eb("key", "in", attachments),
          eb("thumbKey", "in", attachments),
        ]),
      )
      .execute();
    for (const row of rows) {
      found.add(row.key);
      if (row.thumbKey) found.add(row.thumbKey);
    }
  }
  const exports = keys.filter((key) => EXPORT.test(key));
  if (exports.length > 0) {
    const rows = await db
      .selectFrom("jobs")
      .select("fileKey")
      .where("fileKey", "in", exports)
      .execute();
    for (const row of rows) if (row.fileKey) found.add(row.fileKey);
  }
  const staged = keys.filter((key) => STAGED.test(key));
  if (staged.length > 0) {
    const rows = await db
      .selectFrom("stagedUploads")
      .select("fileKey")
      .where("fileKey", "in", staged)
      .execute();
    for (const row of rows) found.add(row.fileKey);
  }
  const points = keys.filter((key) => RESTORE_POINT.test(key));
  if (points.length > 0) {
    const rows = await db
      .selectFrom("restorePoints")
      .select("fileKey")
      .where("fileKey", "in", points)
      .execute();
    for (const row of rows) found.add(row.fileKey);
  }
  return found;
}

/** A key the sweep knows how to check. Any other kind is always kept. */
function checkable(key: string): boolean {
  return (
    ATTACHMENT.test(key) ||
    EXPORT.test(key) ||
    STAGED.test(key) ||
    RESTORE_POINT.test(key)
  );
}

export type SweepReport = {
  checked: number;
  removed: number;
  tidied: number;
  /**
   * Why the files no row names were left, when they were: another database
   * uses the store, or this one has not been alone on it for long enough.
   */
  kept: { count: number; shared: boolean; until: Date } | null;
};

/** Until when the sweep deletes nothing; null when it may. */
function heldUntil(standing: Standing, now: Date): Date | null {
  const until = new Date(standing.aloneSince.getTime() + ALONE_BEFORE_SWEEP_MS);
  return until > now ? until : null;
}

/**
 * Deletes files that no row names: an attachment or a thumbnail whose
 * upload never reached its row, an export, a staged upload or a restore
 * point whose row is gone. A file less than a day old is left, so a write
 * in progress is never swept, and so is one younger than this database's
 * last mark on the store.
 *
 * A store belongs to one instance: another's files look orphaned. Nothing
 * is deleted until this database has been alone on it for seven days
 * (`marks.ts`), unless `force` says the store is its own. The marks are
 * read first, and the store signed before anything goes: the files are
 * then walked once, a batch at a time, whatever the store holds.
 */
export async function sweepOrphanFiles(
  deps: { db: Database; files: FileStore },
  options: {
    now?: Date;
    dryRun?: boolean;
    force?: boolean;
    onOrphan?: (key: string) => void;
    onError: (key: string, error: unknown) => void;
  },
): Promise<SweepReport> {
  const now = options.now ?? new Date();
  const before = new Date(now.getTime() - SWEEP_GRACE_MS);
  const marks: FileEntry[] = [];
  for await (const entry of deps.files.list("marks/")) marks.push(entry);
  const standing = await readStanding(deps.db, marks, now);
  const until = options.force ? null : heldUntil(standing, now);
  // First: a store that cannot be signed is not deleted from.
  if (!options.dryRun) await signStore(deps, marks, standing, now);
  const deletes = !options.dryRun && !until;
  // What came after this database's last mark may be known to another alone.
  const { signedAt } = standing;
  const report: SweepReport = { checked: 0, removed: 0, tidied: 0, kept: null };
  let due = 0;

  let batch: FileEntry[] = [];
  const look = async () => {
    const named = await referenced(
      deps.db,
      batch.map((entry) => entry.key),
    );
    for (const entry of batch) {
      if (named.has(entry.key)) continue;
      if (signedAt && entry.modifiedAt >= signedAt) continue;
      due += 1;
      options.onOrphan?.(entry.key);
      if (!deletes) continue;
      try {
        await deps.files.delete(entry.key);
        report.removed += 1;
      } catch (error) {
        options.onError(entry.key, error);
      }
    }
    batch = [];
  };
  for await (const entry of deps.files.list()) {
    if (entry.modifiedAt >= before || !checkable(entry.key)) continue;
    report.checked += 1;
    batch.push(entry);
    if (batch.length >= BATCH) await look();
  }
  if (batch.length > 0) await look();

  if (until) {
    report.kept = { count: due, shared: standing.shared, until };
  } else if (options.dryRun) {
    report.removed = due;
  }
  if (options.dryRun) return report;
  report.tidied = await deps.files.tidy(before);
  return report;
}
