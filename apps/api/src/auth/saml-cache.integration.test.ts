/**
 * The SAML requests an instance waits an answer for: each answered once,
 * and none past its time.
 */
import { randomBytes } from "node:crypto";
import { ceilingOf } from "@anygriddb/core";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDatabase } from "../test-database.js";
import { keyRing } from "./key-ring.js";
import { samlRequestCache } from "./saml-cache.js";
import { hashSessionToken } from "./session.js";

const TTL_MS = ceilingOf("protocol.saml_request_ms");

describe("the SAML requests waiting for an answer", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  const key = keyRing(randomBytes(32));
  const requestId = () => `_${randomBytes(8).toString("hex")}`;

  beforeAll(async () => {
    const created = await createTestDatabase("saml_cache");
    db = created.db;
    close = created.close;
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  const expiry = async (id: string) =>
    (
      await db
        .selectFrom("oauthStates")
        .select("expiresAt")
        .where("stateHash", "=", hashSessionToken(id))
        .executeTakeFirstOrThrow()
    ).expiresAt;

  it("gives a request back until it is answered, then never again", async () => {
    const cache = samlRequestCache(db, key);
    const id = requestId();
    const before = Date.now();
    const saved = await cache.saveAsync(id, "2026-12-09T07:00:00.000Z");
    expect(saved?.value).toBe("2026-12-09T07:00:00.000Z");
    expect(saved?.createdAt).toBeGreaterThanOrEqual(before);
    const expiresAt = (await expiry(id)).getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + TTL_MS);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + TTL_MS);
    expect(await cache.getAsync(id)).toBe("2026-12-09T07:00:00.000Z");
    expect(await cache.removeAsync(id)).toBe("2026-12-09T07:00:00.000Z");
    expect(await cache.getAsync(id)).toBeNull();
    expect(await cache.removeAsync(id)).toBeNull();
  });

  it("knows nothing of a request it never sent, nor of none", async () => {
    const cache = samlRequestCache(db, key);
    const kept = requestId();
    await cache.saveAsync(kept, "kept");
    expect(await cache.getAsync(requestId())).toBeNull();
    expect(await cache.removeAsync(requestId())).toBeNull();
    expect(await cache.removeAsync(null)).toBeNull();
    expect(await cache.getAsync(kept)).toBe("kept");
  });

  it("forgets a request once its time is up", async () => {
    const cache = samlRequestCache(db, key);
    const id = requestId();
    await cache.saveAsync(id, "late");
    const expiresAt = await expiry(id);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(expiresAt.getTime() - 1);
      expect(await cache.getAsync(id)).toBe("late");
      vi.setSystemTime(expiresAt);
      expect(await cache.getAsync(id)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
