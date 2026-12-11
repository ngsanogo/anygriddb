import { describe, expect, it } from "vitest";
import { AppError } from "@anygriddb/core";
import {
  assertSignInAddressAllowed,
  SignInAllowList,
  parseSignInCidr,
} from "./sign-in-allowlist.js";

const refusal = (entry: string) => {
  try {
    parseSignInCidr(entry);
    return "accepted";
  } catch (error) {
    return error instanceof AppError
      ? `${error.code} ${String(error.detail)}`
      : "not an AppError";
  }
};

describe("sign-in allowlist", () => {
  it("parses addresses and CIDR ranges", () => {
    expect(parseSignInCidr("192.0.2.10")).toEqual({
      address: "192.0.2.10",
      family: 4,
    });
    expect(parseSignInCidr(" 192.0.2.0/24 ")).toEqual({
      address: "192.0.2.0",
      bits: 24,
      family: 4,
    });
    expect(parseSignInCidr("2001:db8::/32")).toEqual({
      address: "2001:db8::",
      bits: 32,
      family: 6,
    });
    expect(parseSignInCidr("0.0.0.0/0").bits).toBe(0);
    expect(parseSignInCidr("192.0.2.1/32").bits).toBe(32);
    expect(parseSignInCidr("2001:db8::1/128").bits).toBe(128);
  });

  it("refuses what is not one address or range of its family", () => {
    const entries = [
      "not-an-ip",
      "192.0.2.0/24/8",
      "192.0.2.0/33",
      "2001:db8::/129",
      // A slash with nothing after it is not the range of every address.
      "192.0.2.0/",
      "192.0.2.0/-1",
      "192.0.2.0/2.5",
      "192.0.2.0/0x18",
      "192.0.2.0/2e1",
      "192.0.2.0/ 24",
      "[2001:db8::1]",
    ];
    expect(Object.fromEntries(entries.map((e) => [e, refusal(e)]))).toEqual(
      Object.fromEntries(
        entries.map((e) => [e, "invalid_input signInAllowlist"]),
      ),
    );
  });

  it("allows any address when empty, and filters when set", () => {
    expect(new SignInAllowList([]).allows("203.0.113.9")).toBe(true);
    expect(new SignInAllowList([]).allows(undefined)).toBe(true);
    const list = new SignInAllowList(["192.0.2.0/24"]);
    expect(list.allows("192.0.2.50")).toBe(true);
    expect(list.allows("203.0.113.9")).toBe(false);
    expect(() =>
      assertSignInAddressAllowed(["192.0.2.0/24"], "203.0.113.9"),
    ).toThrow(new AppError("sign_in_address_denied"));
    expect(() =>
      assertSignInAddressAllowed(["192.0.2.0/24"], "192.0.2.50"),
    ).not.toThrow();
  });

  it("holds one address to itself", () => {
    const list = new SignInAllowList(["192.0.2.10"]);
    expect(list.allows("192.0.2.10")).toBe(true);
    expect(list.allows("192.0.2.11")).toBe(false);
  });

  it("refuses a request whose address it cannot read once a list is set", () => {
    const list = new SignInAllowList(["192.0.2.0/24"]);
    expect(
      [undefined, null, "", "unknown"].map((ip) => list.allows(ip)),
    ).toEqual([false, false, false, false]);
  });

  it("reads IPv6, in brackets or not, and IPv4 as a dual-stack server sees it", () => {
    const list = new SignInAllowList(["2001:db8::/32", "192.0.2.0/24"]);
    expect(list.allows("2001:db8::7")).toBe(true);
    expect(list.allows("[2001:db8::7]")).toBe(true);
    expect(list.allows("2001:db9::7")).toBe(false);
    expect(list.allows("[2001:db9::7]")).toBe(false);
    expect(list.allows("::ffff:192.0.2.50")).toBe(true);
    expect(list.allows("::ffff:203.0.113.9")).toBe(false);
  });
});
