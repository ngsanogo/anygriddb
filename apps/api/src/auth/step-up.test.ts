import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./access.js", () => ({
  factorMethods: vi.fn(),
}));

vi.mock("./argon2.js", () => ({
  verifyPassword: vi.fn(
    async (_hash: string, password: string) => password === "right",
  ),
}));

vi.mock("./totp.js", () => ({
  consumeTotpCode: vi.fn(
    async (_db: unknown, _id: string, code: string) => code === "111111",
  ),
}));

vi.mock("./backup-store.js", () => ({
  consumeBackupCode: vi.fn(async () => false),
}));

import { keyRing } from "./key-ring.js";
import { factorMethods } from "./access.js";
import {
  confirmStepUp,
  FRESH_STEP_UP_MS,
  proveStepUp,
  requireStepUp,
  stepUpIsFresh,
  stepUpNeeds,
} from "./step-up.js";

const key = keyRing(Buffer.alloc(32, 7));

function dbWithPassword(hasPassword: boolean) {
  return {
    selectFrom: () => ({
      select: () => ({
        where: () => ({
          executeTakeFirst: async () =>
            hasPassword ? { hash: "argon" } : undefined,
        }),
      }),
    }),
  } as never;
}

describe("proveStepUp", () => {
  beforeEach(() => {
    vi.mocked(factorMethods).mockReset();
  });

  it("accepts the password when the account has one", async () => {
    vi.mocked(factorMethods).mockResolvedValue([]);
    expect(
      await proveStepUp(dbWithPassword(true), key, {
        userId: "u",
        startedAt: new Date(),
        proof: { password: "right" },
      }),
    ).toBe("ok");
  });

  it("rejects a missing proof", async () => {
    vi.mocked(factorMethods).mockResolvedValue(["totp"]);
    expect(
      await proveStepUp(dbWithPassword(true), key, {
        userId: "u",
        startedAt: new Date(),
        proof: {},
      }),
    ).toBe("missing");
  });

  it("accepts a TOTP code for an SSO-only account with an authenticator", async () => {
    vi.mocked(factorMethods).mockResolvedValue(["totp"]);
    expect(
      await proveStepUp(dbWithPassword(false), key, {
        userId: "u",
        startedAt: new Date(),
        proof: { factorCode: "111111" },
      }),
    ).toBe("ok");
  });

  it("asks a fresh sign-in for a passkey-only SSO account when stale", async () => {
    vi.mocked(factorMethods).mockResolvedValue(["webauthn"]);
    const startedAt = new Date(Date.now() - FRESH_STEP_UP_MS - 1_000);
    expect(
      await proveStepUp(dbWithPassword(false), key, {
        userId: "u",
        startedAt,
        proof: {},
      }),
    ).toBe("stale");
  });

  const prove = (
    hasPassword: boolean,
    proof: { password?: string; factorCode?: string },
    startedAt: Date | null = new Date(),
    now?: Date,
  ) =>
    proveStepUp(dbWithPassword(hasPassword), key, {
      userId: "u",
      startedAt,
      proof,
      ...(now ? { now } : {}),
    });

  it("asks an account with a password or an authenticator for it, passkey and fresh sign-in or not", async () => {
    const accounts = [
      [true, ["webauthn"]],
      [false, ["totp", "webauthn"]],
      [true, ["totp", "webauthn"]],
      [false, []],
    ] as const;
    for (const [hasPassword, methods] of accounts) {
      vi.mocked(factorMethods).mockResolvedValue([...methods]);
      expect(await prove(hasPassword, {})).toBe("missing");
    }
  });

  it("says a proof the account cannot give is wrong, not missing", async () => {
    vi.mocked(factorMethods).mockResolvedValue([]);
    expect(await prove(true, { factorCode: "111111" })).toBe("wrong");
    vi.mocked(factorMethods).mockResolvedValue(["totp"]);
    expect(await prove(false, { password: "right" })).toBe("wrong");
    expect(await prove(true, { password: "wrong" })).toBe("wrong");
    expect(await prove(false, { factorCode: "222222" })).toBe("wrong");
  });

  it("refuses a password or a code a passkey-only account offers, fresh sign-in or not", async () => {
    vi.mocked(factorMethods).mockResolvedValue(["webauthn"]);
    expect(await prove(false, { password: "right" })).toBe("wrong");
    expect(await prove(false, { factorCode: "111111" })).toBe("wrong");
  });

  it("takes a passkey-only account's sign-in as old as the window, not a moment older nor of an unknown time", async () => {
    vi.mocked(factorMethods).mockResolvedValue(["webauthn"]);
    const now = new Date("2026-03-02T10:00:00Z");
    const ago = (ms: number) => new Date(now.getTime() - ms);
    expect(await prove(false, {}, ago(FRESH_STEP_UP_MS), now)).toBe("ok");
    expect(await prove(false, {}, ago(FRESH_STEP_UP_MS + 1), now)).toBe(
      "stale",
    );
    expect(await prove(false, {}, null, now)).toBe("stale");
  });

  it("accepts a fresh sign-in for a passkey-only SSO account", async () => {
    vi.mocked(factorMethods).mockResolvedValue(["webauthn"]);
    expect(
      await proveStepUp(dbWithPassword(false), key, {
        userId: "u",
        startedAt: new Date(),
        proof: {},
      }),
    ).toBe("ok");
  });
});

describe("what a step-up asks, and of whom", () => {
  beforeEach(() => {
    vi.mocked(factorMethods).mockReset();
  });

  it("asks the password, else the authenticator's code, else a fresh sign-in", async () => {
    vi.mocked(factorMethods).mockResolvedValue(["totp"]);
    expect(await stepUpNeeds(dbWithPassword(true), "u")).toBe("password");
    expect(await stepUpNeeds(dbWithPassword(false), "u")).toBe("code");
    vi.mocked(factorMethods).mockResolvedValue(["webauthn"]);
    expect(await stepUpNeeds(dbWithPassword(false), "u")).toBe("sign_in");
  });

  it("finds no step-up for a request without a session, and asks nothing of the database", async () => {
    const db = { selectFrom: vi.fn() };
    expect(await stepUpIsFresh(db as never, undefined)).toBe(false);
    expect(await stepUpIsFresh(db as never, "not a session")).toBe(false);
    expect(db.selectFrom).not.toHaveBeenCalled();
  });

  it("refuses an API token, before it reads anything", async () => {
    const db = { selectFrom: vi.fn(), updateTable: vi.fn() };
    const ctx = {
      tokenScope: { tokenId: "t" },
      db,
      req: { cookies: {} },
    } as never;
    await expect(requireStepUp(ctx)).rejects.toMatchObject({
      code: "access_denied",
    });
    await expect(
      confirmStepUp(ctx, "u", { password: "right" }),
    ).rejects.toMatchObject({ code: "access_denied" });
    expect(db.selectFrom).not.toHaveBeenCalled();
  });
});
