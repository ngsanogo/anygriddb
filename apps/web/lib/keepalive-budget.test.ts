import { afterEach, describe, expect, it } from "vitest";
import {
  bodyBytes,
  KEEPALIVE_BUDGET_BYTES,
  keepaliveFree,
  releaseKeepalive,
  reserveKeepalive,
} from "./keepalive-budget";

afterEach(() => {
  // Each test leaves the pool empty: a leftover reservation would make
  // the next one fail for a reason of its own.
  releaseKeepalive(KEEPALIVE_BUDGET_BYTES);
});

describe("the browser's keepalive budget", () => {
  it("counts UTF-8 bytes, not characters", () => {
    // One accented letter is two bytes; a length of 1 would under-count.
    expect(bodyBytes("é")).toBe(2);
    expect(bodyBytes("a".repeat(100))).toBe(100);
  });

  it("holds what fits and refuses what would pass the browser's limit", () => {
    expect(keepaliveFree()).toBe(KEEPALIVE_BUDGET_BYTES);
    expect(reserveKeepalive(KEEPALIVE_BUDGET_BYTES)).toBe(true);
    expect(keepaliveFree()).toBe(0);
    expect(reserveKeepalive(1)).toBe(false);
    releaseKeepalive(KEEPALIVE_BUDGET_BYTES);
    expect(keepaliveFree()).toBe(KEEPALIVE_BUDGET_BYTES);
  });

  it("frees the reservation so a later request may keep again", () => {
    const half = Math.floor(KEEPALIVE_BUDGET_BYTES / 2) + 1;
    expect(reserveKeepalive(half)).toBe(true);
    expect(reserveKeepalive(half)).toBe(false);
    releaseKeepalive(half);
    expect(reserveKeepalive(half)).toBe(true);
    releaseKeepalive(half);
  });

  it("refuses a size the browser would never keep", () => {
    expect(reserveKeepalive(Number.POSITIVE_INFINITY)).toBe(false);
    expect(reserveKeepalive(-1)).toBe(false);
    expect(keepaliveFree()).toBe(KEEPALIVE_BUDGET_BYTES);
  });
});
