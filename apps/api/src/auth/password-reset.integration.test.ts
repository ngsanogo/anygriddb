/**
 * What a reset link and a change of password give, against a real
 * database: a password only to an account that may keep one, and links
 * kept a week once they no longer work.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "../test-database.js";
import {
  changePassword,
  createResetLink,
  passwordState,
  purgeResetLinks,
  resetPassword,
} from "./password-reset.js";

const suffix = randomBytes(6).toString("hex");
const POLICY = { passwordMinLength: 12, instanceName: "AnyGridDB" };
const DAY = 86_400_000;

describe("a password given by a link or changed", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;

  const someone = async (label: string) =>
    (
      await db
        .insertInto("users")
        .values({
          email: `${label}-${randomBytes(4).toString("hex")}-${suffix}@example.org`,
          displayName: label,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;

  const bindToProvider = (userId: string) =>
    db
      .insertInto("ssoIdentities")
      .values({
        provider: "oidc",
        issuer: "https://idp.example.org",
        subject: `subject-${randomBytes(4).toString("hex")}`,
        userId,
      })
      .execute();

  const strong = () => `Quiet harbour ${randomBytes(6).toString("hex")}`;

  beforeAll(async () => {
    const created = await createTestDatabase("password_reset");
    db = created.db;
    close = created.close;
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("gives no password through a link once the account signs on through its provider", async () => {
    const bound = await someone("bound-later");
    const { token } = await createResetLink(db, {
      userId: bound,
      createdBy: null,
      ttlMs: DAY,
    });
    await bindToProvider(bound);
    await expect(
      resetPassword(db, token, strong(), POLICY),
    ).rejects.toMatchObject({ code: "sso_account" });
    expect(await passwordState(db, bound)).toBe("provider");

    // The same link to an account that is no provider's gives it one.
    const plain = await someone("plain");
    const link = await createResetLink(db, {
      userId: plain,
      createdBy: null,
      ttlMs: DAY,
    });
    await resetPassword(db, link.token, strong(), POLICY);
    expect(await passwordState(db, plain)).toBe("set");
  });

  it("refuses a change of password to an account that has none", async () => {
    const bound = await someone("no-password");
    await bindToProvider(bound);
    await expect(
      changePassword(db, { userId: bound, password: strong() }),
    ).rejects.toMatchObject({ code: "sso_account" });
    expect(await passwordState(db, bound)).toBe("provider");
  });

  it("keeps a link a week after it ends, then deletes it", async () => {
    const userId = await someone("links");
    const link = (label: string, expiresAt: Date) =>
      db
        .insertInto("passwordResets")
        .values({
          userId,
          tokenHash: `${label}-${randomBytes(8).toString("hex")}`,
          createdBy: null,
          expiresAt,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
    const live = await link("live", new Date(Date.now() + DAY));
    const recent = await link("recent", new Date(Date.now() - DAY));
    const old = await link("old", new Date(Date.now() - 8 * DAY));
    await purgeResetLinks(db);
    const kept = await db
      .selectFrom("passwordResets")
      .select("id")
      .where("userId", "=", userId)
      .execute();
    expect(kept.map((row) => row.id).sort()).toEqual(
      [live.id, recent.id].sort(),
    );
    expect(kept.map((row) => row.id)).not.toContain(old.id);
  });
});
