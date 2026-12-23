/**
 * A base's file as a published version wrote it, read by this one: what
 * comes in is all that was in it. ADR 0200 promises that a file written by
 * any version of a major line is read by those after it; this one is from
 * before the first. `fixtures/base-0.32.0.zip` is what an instance exported
 * before 0.32.0, its kind alone renamed as the guide says (ADR 0222),
 * made-up data only: every type of field a snapshot carries, links, a
 * lookup, a rollup, formulas, each type of view, a dashboard, a folder, two
 * files and a member. It is never written again: a later version's export
 * is added beside it.
 */
import { mkdtemp, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BaseSnapshot, SnapshotLine } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DiskStore } from "../files/index.js";
import { createTestDatabase } from "../test-database.js";
import { importBaseSnapshot } from "./base-snapshot.js";
import { openStagedSnapshot, stageSnapshotFile } from "./snapshot-stage.js";
import { snapshotOf } from "./snapshot.test-helpers.js";

/** The rows an import may bring, as an instance holds them unless set. */
const IMPORT_ROWS = 1_000_000;

const VERSIONS = ["0.32.0"];

/** What a file holds, its attachments named by what they are. */
async function contentOf(
  snapshot: BaseSnapshot,
  readLines: (key: string) => AsyncIterable<SnapshotLine>,
) {
  const rows: Record<string, SnapshotLine[]> = {};
  for (const table of snapshot.tables) {
    const lines: SnapshotLine[] = [];
    if (table.rowCount) {
      for await (const line of readLines(table.key)) lines.push(line);
    }
    rows[table.key] = lines;
  }
  // The day it was written, and the ids its files take there, are its own.
  const { exportedAt: _written, files = [], ...rest } = snapshot;
  let text = JSON.stringify({ ...rest, rows });
  for (const file of files) text = text.replaceAll(file.id, file.sha256);
  return {
    ...(JSON.parse(text) as Omit<BaseSnapshot, "files"> & {
      rows: Record<string, unknown[]>;
    }),
    files: files
      .map(({ name, size, sha256 }) => ({ name, size, sha256 }))
      .sort((left, right) => (left.name < right.name ? -1 : 1)),
  };
}

describe("a base's file written by a published version", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let files: DiskStore;

  beforeAll(async () => {
    const created = await createTestDatabase("published-snapshot");
    db = created.db;
    close = created.close;
    files = new DiskStore(await mkdtemp(join(tmpdir(), "tableurdb-files-")));
  });
  afterAll(async () => {
    await close?.();
  });

  it.each(VERSIONS)("%s: comes in whole", async (version) => {
    const filename = `base-${version}.zip`;
    const path = fileURLToPath(
      new URL(`fixtures/${filename}`, import.meta.url),
    );
    const importer = await db
      .insertInto("users")
      .values({ email: "importer@example.org", displayName: "Importer" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const staged = await stageSnapshotFile(db, files, {
      userId: importer.id,
      path,
      size: (await stat(path)).size,
      filename,
      maxRows: IMPORT_ROWS,
    });
    const opened = await openStagedSnapshot(
      db,
      files,
      staged.snapshotId,
      importer.id,
      IMPORT_ROWS,
    );
    try {
      // The people it names have an account here.
      const people = (opened.snapshot.members ?? []).map(({ email }) => email);
      expect(people).toHaveLength(1);
      await db
        .insertInto("users")
        .values(people.map((email) => ({ email, displayName: email })))
        .execute();
      const { baseId, report } = await importBaseSnapshot(
        db,
        files,
        importer.id,
        opened.snapshot,
        {
          restoreMembers: true,
          readFile: opened.readFile,
          readLines: opened.readLines,
          maxRows: 1_000,
        },
      );
      expect(report).toMatchObject({
        files: 2,
        filesMissing: 0,
        filesRefused: 0,
        peopleDropped: 0,
        members: 1,
        membersMissing: 0,
        membersRoleMissing: 0,
        widgetsLeft: 0,
      });

      const again = await snapshotOf(db, files, baseId, { withData: true });
      try {
        const before = await contentOf(opened.snapshot, opened.readLines);
        const after = await contentOf(again.snapshot, again.readLines);
        expect(Object.values(before.rows).map((lines) => lines.length)).toEqual(
          [2, 24],
        );
        // Whoever imports it owns the base, beside the people it names.
        expect(after.members).toEqual(
          expect.arrayContaining(before.members ?? []),
        );
        expect({ ...after, members: [] }).toEqual({ ...before, members: [] });
      } finally {
        await again.close();
      }
    } finally {
      await opened.close();
    }
  });
});
