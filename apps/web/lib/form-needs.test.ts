import { PASSWORD_CHARS } from "@tableurdb/core";
import { describe, expect, it } from "vitest";
import { looksLikeAddress, newPasswordNeeds, unmetNeed } from "./form-needs";

describe("unmetNeed", () => {
  it("lets a form go when nothing is wanting", () => {
    expect(
      unmetNeed([
        { missing: false, say: "Give the group a name.", field: "name" },
        { missing: false, say: "Choose a scope." },
      ]),
    ).toBeNull();
    expect(unmetNeed([])).toBeNull();
  });

  it("says the first need still wanting, in the form's order", () => {
    expect(
      unmetNeed([
        { missing: false, say: "Give the token a name.", field: "name" },
        { missing: true, say: "Choose a scope.", field: "scopes" },
        { missing: true, say: "Give an address.", field: "uri" },
      ]),
    ).toEqual({ missing: true, say: "Choose a scope.", field: "scopes" });
  });
});

describe("looksLikeAddress", () => {
  it("takes something on each side of an @", () => {
    expect(looksLikeAddress("ada@example.org")).toBe(true);
    expect(looksLikeAddress("a@b")).toBe(true);
  });

  it("refuses what the browser refused", () => {
    for (const text of [
      "",
      "ada",
      "@example.org",
      "ada@",
      "ada @example.org",
    ]) {
      expect(looksLikeAddress(text)).toBe(false);
    }
  });
});

describe("newPasswordNeeds", () => {
  const ask = (password: string, again: string) =>
    unmetNeed(
      newPasswordNeeds({
        password,
        again,
        minLength: 12,
        fields: { password: "new", again: "again" },
        say: {
          short: "Too short.",
          long: "Too long.",
          differ: "They differ.",
        },
      }),
    );

  it("says a password longer than an account takes, before it is sent", () => {
    const longest = "x".repeat(PASSWORD_CHARS);
    expect(ask(longest, longest)).toBeNull();
    expect(ask(`${longest}x`, `${longest}x`)).toMatchObject({
      say: "Too long.",
      field: "new",
    });
  });

  it("lets a long enough password typed twice the same go", () => {
    expect(ask("a-long-passphrase", "a-long-passphrase")).toBeNull();
  });

  it("asks for the length first, on the first field", () => {
    expect(ask("short", "other")).toEqual({
      missing: true,
      say: "Too short.",
      field: "new",
    });
  });

  it("asks for the same text twice, on the second field", () => {
    expect(ask("a-long-passphrase", "a-long-passphrase!")).toEqual({
      missing: true,
      say: "They differ.",
      field: "again",
    });
  });
});
