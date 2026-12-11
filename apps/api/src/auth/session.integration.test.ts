/**
 * Every way of signing in ends by opening a session: what it refuses
 * there, and what a token of no live session is given, against a real
 * database.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test-database.js";
import {
  createSession,
  findSession,
  hashSessionToken,
  findSessionUser,
  renewSession,
  revokeSession,
} from "./session.js";

const suffix = randomBytes(6).toString("hex");

describe("opening a session", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let userId = "";
  let disabledId = "";

  const account = async (name: string, disabledAt: Date | null) =>
    (
      await db
        .insertInto("users")
        .values({
          email: `${name}-${suffix}@example.org`,
          displayName: name,
          disabledAt,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  const sessionsOf = (id: string) =>
    db.selectFrom("sessions").select("id").where("userId", "=", id).execute();

  beforeAll(async () => {
    const created = await createTestDatabase("session_open");
    db = created.db;
    close = created.close;
    userId = await account("ada", null);
    disabledId = await account("bo", new Date());
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("refuses a disabled account, and one that is not there", async () => {
    await expect(createSession(db, disabledId)).rejects.toMatchObject({
      code: "account_disabled",
    });
    await expect(
      createSession(db, disabledId, { provider: "oidc" }),
    ).rejects.toMatchObject({ code: "account_disabled" });
    await expect(
      createSession(db, "00000000-0000-4000-8000-00000000abcd"),
    ).rejects.toMatchObject({ code: "account_disabled" });
    expect(await sessionsOf(disabledId)).toEqual([]);
  });

  it("refuses a sign-on whose provider's session has ended, and ends with it", async () => {
    await expect(
      createSession(db, userId, {
        provider: "oidc",
        mustEndAt: new Date(Date.now() - 1_000),
      }),
    ).rejects.toMatchObject({ code: "invalid_credentials" });
    expect(await sessionsOf(userId)).toEqual([]);
    const end = new Date(Date.now() + 60_000);
    const opened = await createSession(db, userId, {
      provider: "oidc",
      mustEndAt: end,
    });
    expect(opened.expiresAt.getTime()).toBe(end.getTime());
    expect((await findSessionUser(db, opened.token))?.id).toBe(userId);
  });

  it("renews and drops nothing for a token of no live session", async () => {
    const opened = await createSession(db, userId);
    const unknown = randomBytes(32).toString("base64url");
    for (const token of [undefined, "short", unknown]) {
      expect(await findSession(db, token)).toBeNull();
      expect(await revokeSession(db, token)).toBeNull();
      expect(await findSessionUser(db, token)).toBeNull();
    }
    expect((await findSessionUser(db, opened.token))?.id).toBe(userId);
    expect(await revokeSession(db, opened.token)).toMatchObject({ userId });
    expect(await findSessionUser(db, opened.token)).toBeNull();
  });

  it("renews from the call's own read, never lowering an end nor reviving one", async () => {
    const endOf = async (id: string) =>
      (
        await db
          .selectFrom("sessions")
          .select("expiresAt")
          .where("id", "=", id)
          .executeTakeFirst()
      )?.expiresAt;
    const nearEnd = async () => {
      const opened = await createSession(db, userId);
      await db
        .updateTable("sessions")
        .set({ expiresAt: new Date(Date.now() + 60_000) })
        .where("tokenHash", "=", hashSessionToken(opened.token))
        .execute();
      const found = await findSession(db, opened.token);
      if (!found) throw new Error("no session");
      return found;
    };

    // Far from its end, a session is left as it is.
    const fresh = await createSession(db, userId);
    const far = await findSession(db, fresh.token);
    expect(far?.expiresAt.getTime()).toBe(fresh.expiresAt.getTime());
    expect(far && (await renewSession(db, far))).toBeNull();

    // Near it, its end moves on, and to no earlier one than another call
    // set meanwhile.
    const found = await nearEnd();
    const now = new Date();
    const next = await renewSession(db, found, now);
    expect(next?.getTime()).toBeGreaterThan(found.expiresAt.getTime());
    expect((await endOf(found.id))?.getTime()).toBe(next?.getTime());
    expect(
      await renewSession(db, found, new Date(now.getTime() - 10_000)),
    ).toBeNull();
    expect((await endOf(found.id))?.getTime()).toBe(next?.getTime());

    // One that ended, or was ended, after the read stays so.
    const lapsed = await nearEnd();
    const past = new Date(Date.now() - 1_000);
    await db
      .updateTable("sessions")
      .set({ expiresAt: past })
      .where("id", "=", lapsed.id)
      .execute();
    expect(await renewSession(db, lapsed)).toBeNull();
    expect((await endOf(lapsed.id))?.getTime()).toBe(past.getTime());
    const revoked = await nearEnd();
    await db.deleteFrom("sessions").where("id", "=", revoked.id).execute();
    expect(await renewSession(db, revoked)).toBeNull();
    expect(await endOf(revoked.id)).toBeUndefined();
  });
});
