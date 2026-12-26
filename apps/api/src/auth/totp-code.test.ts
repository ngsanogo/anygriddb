import { describe, expect, it } from "vitest";
import {
  acceptedTotpStep,
  decodeBase32,
  encodeBase32,
  totpCode,
} from "./totp-code.js";

/** RFC 6238's SHA-1 secret, and the code it gives at 59 s (step 1). */
const SECRET = Buffer.from("12345678901234567890");
const ENCODED = encodeBase32(SECRET);
const STEP_MS = 30_000;
const codeAt = (step: number) => totpCode(SECRET, step * STEP_MS);

describe("totp", () => {
  it("matches the RFC 6238 SHA-1 vector", () => {
    expect(totpCode(SECRET, 59_000)).toBe("287082");
    expect(decodeBase32(ENCODED).equals(SECRET)).toBe(true);
    expect(acceptedTotpStep(ENCODED, "287082", 59_000)).toBe(1);
    // As an app shows it, in two groups.
    expect(acceptedTotpStep(ENCODED, "287 082", 59_000)).toBe(1);
  });

  it("takes the step before, the step and the step after, and no other", () => {
    const now = 100 * STEP_MS + 5_000;
    expect(
      [98, 99, 100, 101, 102].map((step) =>
        acceptedTotpStep(ENCODED, codeAt(step), now),
      ),
    ).toEqual([null, 99, 100, 101, null]);
  });

  it("takes no step already used, nor one before it", () => {
    const now = 100 * STEP_MS;
    expect(acceptedTotpStep(ENCODED, codeAt(100), now, 100)).toBeNull();
    expect(acceptedTotpStep(ENCODED, codeAt(99), now, 99)).toBeNull();
    expect(acceptedTotpStep(ENCODED, codeAt(101), now, 100)).toBe(101);
  });

  it("refuses what is not six digits, and a secret it cannot read", () => {
    const code = codeAt(100);
    const now = 100 * STEP_MS;
    expect(
      [`${code}0`, `0${code}`, code.slice(1), `${code.slice(0, 5)}x`, ""].map(
        (given) => acceptedTotpStep(ENCODED, given, now),
      ),
    ).toEqual([null, null, null, null, null]);
    expect(acceptedTotpStep("not-base32", code, now)).toBeNull();
  });

  it("writes and reads base32 of any length", () => {
    expect(encodeBase32(Buffer.from("a"))).toBe("ME");
    expect(encodeBase32(Buffer.from("abc"))).toBe("MFRGG");
    expect(decodeBase32("me").toString()).toBe("a");
  });

  it("refuses a long run of padding in one pass", () => {
    const started = performance.now();
    expect(() => decodeBase32(`${"=".repeat(200_000)}A`)).toThrow();
    expect(performance.now() - started).toBeLessThan(1000);
    expect(decodeBase32("MFRGG===").toString()).toBe("abc");
  });
});
