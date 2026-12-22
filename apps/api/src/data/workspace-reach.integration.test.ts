/**
 * The bases of a workspace someone is shown, against a real database: each
 * they reach by a role of theirs or of a group, on the base or on one of
 * its tables, and none whose role has ended, that is in the trash, or
 * where they have none. The roles are read once for the whole list, not
 * once a base.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@tableurdb/db";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test-database.js";
import { withAudit } from "./audit-context.js";
import { insertBase, insertTable } from "./schema-ops.js";
import { trashBase } from "./trash.js";
import { listWorkspaces, readWorkspace } from "./workspaces.js";

const suffix = randomBytes(4).toString("hex");

describe("the bases of a workspace someone reaches", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let owner = "";
  let reader = "";
  let workspaceId = "";

  async function base(name: string) {
    const { id } = await insertBase(db, owner, { name });
    return id;
  }

  const role = (
    values: { scope: "base" | "table"; scopeId: string } & (
      { userId: string } | { groupId: string }
    ) & { endsAt?: Date },
  ) =>
    withAudit(db, { userId: owner }, (tx) =>
      tx
        .insertInto("attributions")
        .values({ role: "viewer", ...values })
        .execute(),
    );

  beforeAll(async () => {
    const created = await createTestDatabase(`workspace_reach_${suffix}`);
    db = created.db;
    close = created.close;
    [owner, reader] = (
      await db
        .insertInto("users")
        .values([
          { email: `owner-${suffix}@example.org`, displayName: "Owner" },
          { email: `reader-${suffix}@example.org`, displayName: "Reader" },
        ])
        .returning("id")
        .execute()
    ).map((row) => row.id) as [string, string];

    const own = await base("By a role of theirs");
    workspaceId = (
      await db
        .selectFrom("bases")
        .select("workspaceId")
        .where("id", "=", own)
        .executeTakeFirstOrThrow()
    ).workspaceId;
    await withAudit(db, { userId: owner }, (tx) =>
      tx
        .insertInto("workspaceMembers")
        .values({ workspaceId, userId: reader, role: "member" })
        .execute(),
    );
    await role({ userId: reader, scope: "base", scopeId: own });

    const team = await withAudit(db, { userId: owner }, async (tx) => {
      const { id } = await tx
        .insertInto("groups")
        .values({ displayName: `Team ${suffix}`, workspaceId })
        .returning("id")
        .executeTakeFirstOrThrow();
      await tx
        .insertInto("groupMembers")
        .values({ groupId: id, userId: reader })
        .execute();
      return id;
    });
    await role({
      groupId: team,
      scope: "base",
      scopeId: await base("By their team"),
    });

    const tableOnly = await base("By one of its tables");
    const { id: table } = await insertTable(db, owner, {
      baseId: tableOnly,
      name: "Shelf",
      columns: [{ name: "name", label: "Name", fieldType: "text" }],
    });
    await role({ userId: reader, scope: "table", scopeId: table });

    await role({
      userId: reader,
      scope: "base",
      scopeId: await base("A role ended"),
      endsAt: new Date(Date.now() - 60_000),
    });
    const trashed = await base("In the trash");
    await role({ userId: reader, scope: "base", scopeId: trashed });
    await trashBase(db, owner, trashed);
    await base("Never shared");
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("counts and names each base reached, and none other", async () => {
    const listed = await listWorkspaces(db, reader);
    expect(listed.find((seat) => seat.id === workspaceId)?.bases).toBe(3);

    const page = await readWorkspace(db, reader, workspaceId);
    expect(page.bases.map((held) => held.name).sort()).toEqual([
      "By a role of theirs",
      "By one of its tables",
      "By their team",
    ]);
    expect(page.otherBases).toBe(0);
  });

  it("reads the roles as often for sixty bases as for six", async () => {
    for (let index = 0; index < 54; index += 1) {
      await role({
        userId: reader,
        scope: "base",
        scopeId: await base(`More ${String(index)}`),
      });
    }
    await sql`analyze attributions`.execute(db);
    const scans = () =>
      sql<{ scans: string }>`
        select coalesce(seq_scan, 0) + coalesce(idx_scan, 0) as scans
        from pg_stat_xact_user_tables where relname = 'attributions'`;
    const counted = await db.transaction().execute(async (tx) => {
      const before = Number((await scans().execute(tx)).rows[0]?.scans ?? 0);
      const listed = await listWorkspaces(tx, reader);
      const page = await readWorkspace(tx, reader, workspaceId);
      const after = Number((await scans().execute(tx)).rows[0]?.scans ?? 0);
      return {
        bases: listed.find((seat) => seat.id === workspaceId)?.bases,
        shown: page.bases.length,
        scans: after - before,
      };
    });
    expect(counted.bases).toBe(57);
    expect(counted.shown).toBe(57);
    // Each read once, by its two indexes at most; once a base before.
    expect(counted.scans).toBeLessThanOrEqual(4);
  });
});
