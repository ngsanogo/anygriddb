/**
 * Roles at a date, rebuilt from the live trail: own bindings, a group's,
 * a change undone, and a trail that no longer reaches the date.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@tableurdb/db";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { keyRing } from "../auth/key-ring.js";
import { insertBase, insertTable } from "./schema-ops.js";
import { giveOnTableOnly } from "./sharing.test-helpers.js";
import { grantMember, setMemberRole } from "./members.js";
import { createMadeRole, updateMadeRole } from "./made-roles.js";
import { rightsAt, rightsAtLabels } from "./rights-at.js";
import {
  addLocalGroupMember,
  createLocalGroup,
  removeLocalGroupMember,
  setGroupRole,
} from "../scim/groups.js";
import type { Env } from "../env.js";
import { createTestDatabase } from "../test-database.js";
import { browserFactory, signUpProved } from "../trpc/caller.test-helpers.js";

const suffix = randomBytes(4).toString("hex");
const PASSWORD = "correct horse battery staple";

describe("rights at a date", () => {
  let db: Database;
  let ownerDb: Database;
  let close: (() => Promise<void>) | undefined;
  let adminId = "";
  let personId = "";
  let baseId = "";

  beforeAll(async () => {
    const created = await createTestDatabase("rights_at");
    db = created.db;
    ownerDb = created.owner.db;
    close = created.close;
    const env = {
      AUTH_ENCRYPTION_KEY: keyRing(randomBytes(32)),
      PUBLIC_URL: "https://grid.example.org",
    } as unknown as Env;
    const browser = browserFactory({
      db: () => db,
      env,
      hub: { closeUser: () => 0, closeAllBut: () => 0, closeSession: () => 0 },
    });
    const admin = browser();
    await admin.signUpFirst({
      email: `ada-${suffix}@example.org`,
      displayName: "Ada",
      password: PASSWORD,
    });
    adminId = (
      await db
        .selectFrom("users")
        .select("id")
        .where("email", "=", `ada-${suffix}@example.org`)
        .executeTakeFirstOrThrow()
    ).id;
    personId = await signUpProved(browser(), db, {
      email: `bea-${suffix}@example.org`,
      displayName: "Bea",
      password: PASSWORD,
    });
    baseId = (await insertBase(db, adminId, { name: `Ledger ${suffix}` })).id;
    await grantMember(db, adminId, {
      baseId,
      email: `bea-${suffix}@example.org`,
      role: "viewer",
    });
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("reports the role held now, and refuses a date the trail does not reach", async () => {
    const now = await rightsAt(db, {
      userId: personId,
      at: new Date(Date.now() + 60_000),
    });
    expect(now.incomplete).toBe(false);
    if (now.incomplete) return;
    expect(now.lines).toEqual([
      expect.objectContaining({
        scope: "base",
        scopeId: baseId,
        role: "viewer",
        groupId: null,
      }),
    ]);

    const before = await rightsAt(db, {
      userId: personId,
      at: new Date("2020-01-01T00:00:00.000Z"),
    });
    expect(before.incomplete).toBe(true);
    if (!before.incomplete) return;
    expect(before.reason).toBe("purged");
    expect(before.earliestKept).not.toBeNull();
  });

  it("walks a role change backward, including one a group gives", async () => {
    const granted = await db
      .selectFrom("auditEvents")
      .select("occurredAt")
      .where("catalogTable", "=", "attributions")
      .where(
        sql<boolean>`coalesce(new_value->>'user_id', new_value->>'userId') = ${personId}`,
      )
      .orderBy("occurredAt", "asc")
      .executeTakeFirstOrThrow();

    await setMemberRole(db, adminId, {
      baseId,
      userId: personId,
      role: "editor",
    });

    const between = new Date(granted.occurredAt.getTime() + 1);
    const then = await rightsAt(db, { userId: personId, at: between });
    expect(then.incomplete).toBe(false);
    if (then.incomplete) return;
    const own = then.lines.find((line) => line.groupId === null);
    expect(own?.role).toBe("viewer");

    const group = await createLocalGroup(db, adminId, {
      displayName: `Finance ${suffix}`,
      description: null,
    });
    await setGroupRole(db, adminId, {
      baseId,
      groupId: group.id,
      role: "commenter",
    });
    await addLocalGroupMember(db, adminId, {
      groupId: group.id,
      userId: personId,
    });
    const withGroup = await rightsAt(db, {
      userId: personId,
      at: new Date(Date.now() + 60_000),
    });
    expect(withGroup.incomplete).toBe(false);
    if (withGroup.incomplete) return;
    expect(withGroup.lines.find((line) => line.groupId === group.id)).toEqual(
      expect.objectContaining({
        role: "commenter",
        groupName: `Finance ${suffix}`,
      }),
    );
  });

  it("says what a made role gave at that date, not what it gives now", async () => {
    const checker = await createMadeRole(db, adminId, {
      name: `Checker ${suffix}`,
      permissions: ["rows.read", "rows.comment"],
    });
    const other = (await insertBase(db, adminId, { name: `Audit ${suffix}` }))
      .id;
    await grantMember(db, adminId, {
      baseId: other,
      email: `bea-${suffix}@example.org`,
      role: checker,
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const given = new Date();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await updateMadeRole(db, adminId, {
      id: checker.id,
      name: `Writer ${suffix}`,
      permissions: ["rows.read", "rows.comment", "rows.write"],
    });

    const lineOn = async (at: Date) => {
      const report = await rightsAt(db, { userId: personId, at });
      if (report.incomplete) throw new Error("the trail reaches the date");
      return report.lines.find((line) => line.scopeId === other);
    };
    expect((await lineOn(given))?.madeRole).toEqual({
      id: checker.id,
      name: `Checker ${suffix}`,
      permissions: ["rows.read", "rows.comment"],
    });
    expect((await lineOn(new Date(Date.now() + 60_000)))?.madeRole).toEqual({
      id: checker.id,
      name: `Writer ${suffix}`,
      permissions: ["rows.read", "rows.comment", "rows.write"],
    });
  });

  it("gives a group's role only while the person was in the group, and names a table's own", async () => {
    const pause = () => new Promise((resolve) => setTimeout(resolve, 5));
    const group = await createLocalGroup(db, adminId, {
      displayName: `Auditors ${suffix}`,
      description: null,
    });
    await setGroupRole(db, adminId, {
      baseId,
      groupId: group.id,
      role: "editor",
    });
    await pause();
    await addLocalGroupMember(db, adminId, {
      groupId: group.id,
      userId: personId,
    });
    await pause();
    await removeLocalGroupMember(db, adminId, {
      groupId: group.id,
      userId: personId,
    });
    const joined = (
      await db
        .selectFrom("auditEvents")
        .select("occurredAt")
        .where("catalogTable", "=", "group_members")
        .where(
          sql<boolean>`coalesce(new_value->>'group_id', old_value->>'group_id') = ${group.id}`,
        )
        .orderBy("occurredAt", "asc")
        .executeTakeFirstOrThrow()
    ).occurredAt.getTime();
    const fromGroup = async (at: number) => {
      const result = await rightsAt(db, { userId: personId, at: new Date(at) });
      return result.incomplete
        ? "incomplete"
        : result.lines
            .filter((line) => line.groupId === group.id)
            .map((line) => `${line.scope} ${line.role ?? ""}`);
    };
    expect([
      await fromGroup(joined - 1),
      await fromGroup(joined + 1),
      await fromGroup(Date.now() + 60_000),
    ]).toEqual([[], ["base editor"], []]);

    const tableId = (
      await insertTable(db, adminId, {
        baseId,
        name: "Entries",
        columns: [{ name: "title", fieldType: "text", label: "Title" }],
      })
    ).id;
    await giveOnTableOnly(db, adminId, tableId, personId, "editor");
    const now = await rightsAt(db, {
      userId: personId,
      at: new Date(Date.now() + 60_000),
    });
    if (now.incomplete) throw new Error("the trail is there");
    expect(
      now.lines
        .filter((line) => line.scope === "table")
        .map((line) => [line.scopeId, line.role, line.groupId]),
    ).toEqual([[tableId, "editor", null]]);
    expect((await rightsAtLabels(db, now.lines)).get(tableId)).toEqual({
      base: `Ledger ${suffix}`,
      table: "Entries",
    });
  });

  it("says the trail is gone when the person's roles remain and every event was purged", async () => {
    await ownerDb.transaction().execute(async (tx) => {
      await sql`select set_config('tableurdb.purge_audit', 'on', true)`.execute(
        tx,
      );
      await sql`delete from audit_events where catalog_table = 'attributions'`.execute(
        tx,
      );
    });
    const report = await rightsAt(db, {
      userId: personId,
      at: new Date(),
    });
    expect(report.incomplete).toBe(true);
  });
});
