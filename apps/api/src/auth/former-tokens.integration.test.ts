/**
 * The secrets given out under the product's former name (ADR 0222): each
 * begins otherwise since 0.32.0, and one that an instance already gave opens
 * what it opened, until it ends or is revoked.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@tableurdb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withAudit } from "../data/audit-context.js";
import { createTestDatabase } from "../test-database.js";
import {
  administratorTokenOf,
  makeAdministratorToken,
} from "./administrator-tokens.js";
import { hashSecret } from "./delegated.js";
import { createApiToken, findApiToken, revokeApiToken } from "./tokens.js";

const suffix = randomBytes(6).toString("hex");

describe("a token made before 0.32.0", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let userId = "";

  beforeAll(async () => {
    const created = await createTestDatabase("former_tokens");
    db = created.db;
    close = created.close;
    userId = (
      await db
        .insertInto("users")
        .values({ email: `ada-${suffix}@example.org`, displayName: "Ada" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    await withAudit(db, { userId, source: "web" }, (tx) =>
      tx
        .insertInto("attributions")
        .values({ userId, scope: "instance", instanceRole: "administrator" })
        .execute(),
    );
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  /** The access `id` as the version before kept it: another secret, `prefix` first. */
  async function former(id: string, prefix: string): Promise<string> {
    const token = `${prefix}${randomBytes(32).toString("base64url")}`;
    await withAudit(db, { userId, source: "web" }, (tx) =>
      tx
        .updateTable("delegatedAccesses")
        .set({ secretHash: hashSecret(token) })
        .where("id", "=", id)
        .execute(),
    );
    return token;
  }

  it("still opens the API for its person, and not once it is revoked", async () => {
    const made = await createApiToken(db, userId, "Script", { days: 1 });
    expect(made.token).toMatch(/^tdb_[A-Za-z0-9_-]{43}$/);
    const token = await former(made.id, "ag_");
    const header = `Bearer ${token}`;
    expect((await findApiToken(db, header))?.user.id).toBe(userId);
    await revokeApiToken(db, userId, made.id);
    expect(await findApiToken(db, header)).toBeNull();
  });

  it.each([
    ["admin_token", "tdba_", "aga_"],
    ["scim_token", "tdbscim_", "agscim_"],
  ] as const)(
    "still opens what a %s opens, and nothing of the other kind",
    async (kind, prefix, before) => {
      const made = await makeAdministratorToken(db, userId, {
        kind,
        name: "Directory",
        days: 1,
        ...(kind === "admin_token" ? { permissions: ["accounts"] } : {}),
      });
      expect(made.token.startsWith(prefix)).toBe(true);
      const token = await former(made.id, before);
      const other = kind === "admin_token" ? "scim_token" : "admin_token";
      expect(
        (await administratorTokenOf(db, kind, `Bearer ${token}`))?.id,
      ).toBe(made.id);
      expect(await administratorTokenOf(db, other, `Bearer ${token}`)).toBe(
        null,
      );
    },
  );
});
