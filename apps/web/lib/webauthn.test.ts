import { describe, expect, it } from "vitest";
import { SaidNoFault } from "./no-fault";
import { isOwnFault } from "./report-failure";
import { askBrowser } from "./webauthn";

/** What a ceremony that ends on this failure of the browser throws. */
const after = (cause: Error) =>
  askBrowser(() => Promise.reject(cause)).catch((error: unknown) => error);

describe("askBrowser", () => {
  it("gives the passkey the browser gave", async () => {
    expect(await askBrowser(() => Promise.resolve("signed"))).toBe("signed");
  });

  it("says a window closed or left too long as no passkey given, and reports none", async () => {
    for (const name of ["NotAllowedError", "AbortError"]) {
      const cause = await after(Object.assign(new Error("x"), { name }));
      expect(cause).toBeInstanceOf(SaidNoFault);
      expect((cause as SaidNoFault).said.message).toBe(
        "No passkey was given. Try again, or use another way.",
      );
      expect(isOwnFault(cause)).toBe(false);
    }
  });

  it("says a key the account has already", async () => {
    const cause = await after(
      Object.assign(new Error("x"), { name: "InvalidStateError" }),
    );
    expect((cause as SaidNoFault).said.message).toBe(
      "This passkey is already registered on your account.",
    );
  });

  it("leaves any other failure as it is", async () => {
    const cause = new TypeError("Failed to fetch");
    expect(await after(cause)).toBe(cause);
  });
});
