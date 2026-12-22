/**
 * Whether a store is this database's alone (ADR 0214). The sweep deletes
 * the files no row names, and only one database can say which those are: a
 * copy of the instance left on the same bucket, or a database brought back
 * to last week, names fewer, and would delete what people sent since.
 *
 * Every night a database signs the store with a mark of its own, a new one
 * each time, and takes its last one away. A mark it did not make is
 * another database's, or its own from a life it was brought back from.
 */
import { randomUUID } from "node:crypto";
import type { Database } from "@tableurdb/db";
import { z } from "zod";
import type { FileEntry, FileStore } from "./store.js";

const HOUR_MS = 60 * 60 * 1000;

/** Signed every night: one older than two is of a database that stopped. */
const MARK_FRESH_MS = 48 * HOUR_MS;

/** How long a database is alone on a store before it deletes from it. */
export const ALONE_BEFORE_SWEEP_MS = 7 * 24 * HOUR_MS;

/** The row of `instance_settings` this is kept in; no person sets it. */
const KEY = "fileStoreMark";

const signatureSchema = z.object({
  /** The key of the mark this database left in the store. */
  mark: z.string(),
  /** Since when it has found no mark there but its own. */
  aloneSince: z.iso.datetime(),
  /** Whether it found another's, the last time it signed. */
  shared: z.boolean(),
});
type Signature = z.infer<typeof signatureSchema>;

async function readSignature(db: Database): Promise<Signature | undefined> {
  const row = await db
    .selectFrom("instanceSettings")
    .select("value")
    .where("key", "=", KEY)
    .executeTakeFirst();
  return signatureSchema.safeParse(row?.value).data;
}

async function writeSignature(
  db: Database,
  signature: Signature,
): Promise<void> {
  const value = JSON.stringify(signature);
  await db
    .insertInto("instanceSettings")
    .values({ key: KEY, value })
    .onConflict((conflict) =>
      conflict.column("key").doUpdateSet({ value, updatedAt: new Date() }),
    )
    .execute();
}

export type Standing = {
  /** Another database signed the store these last two days. */
  shared: boolean;
  aloneSince: Date;
  /**
   * When this database last signed. A file older than that was there for it
   * to name; a younger one may be known to another database alone.
   */
  signedAt: Date | null;
};

/** What the marks found in the store say, without signing it. */
export async function readStanding(
  db: Database,
  marks: readonly FileEntry[],
  now: Date,
): Promise<Standing> {
  const last = await readSignature(db);
  const own = marks.find((entry) => entry.key === last?.mark);
  const shared = marks.some(
    (entry) =>
      entry !== own &&
      now.getTime() - entry.modifiedAt.getTime() < MARK_FRESH_MS,
  );
  // Its own mark missing, this is not the store it signed, or not since.
  const aloneSince = last && own && !shared ? new Date(last.aloneSince) : now;
  return { shared, aloneSince, signedAt: own?.modifiedAt ?? null };
}

/**
 * Signs the store. The new mark is in place before the last one goes: two
 * databases that sign at the same instant each leave theirs, and the next
 * night both find it.
 */
export async function signStore(
  deps: { db: Database; files: FileStore },
  marks: readonly FileEntry[],
  standing: Standing,
  now: Date,
): Promise<void> {
  const last = await readSignature(deps.db);
  const mark = `marks/${randomUUID()}`;
  await deps.files.put(mark, Buffer.from(now.toISOString()), "text/plain");
  await writeSignature(deps.db, {
    mark,
    aloneSince: standing.aloneSince.toISOString(),
    shared: standing.shared,
  });
  for (const entry of marks) {
    const age = now.getTime() - entry.modifiedAt.getTime();
    if (entry.key === last?.mark || age >= MARK_FRESH_MS) {
      await deps.files.delete(entry.key);
    }
  }
}

/** Whether another database used the store when this one last signed it. */
export async function storeIsShared(db: Database): Promise<boolean> {
  return (await readSignature(db))?.shared ?? false;
}
