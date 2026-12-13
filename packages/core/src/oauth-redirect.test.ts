import { describe, expect, it } from "vitest";
import { isRedirectAddress, redirectAddresses } from "./oauth-redirect";

describe("the address an application is sent back to", () => {
  it("is HTTPS, or HTTP on the machine itself", () => {
    for (const address of [
      "https://app.example.org/callback",
      "https://app.example.org/callback?from=grid",
      "http://127.0.0.1:8765/callback",
      "http://localhost/callback",
      "http://[::1]:8765",
    ]) {
      expect(isRedirectAddress(address), address).toBe(true);
    }
  });

  it("is refused elsewhere, with a fragment, an account, or a backslash", () => {
    for (const address of [
      "http://app.example.org/callback",
      "http://127.0.0.1.example.org/callback",
      "https://app.example.org/callback#part",
      "https://someone:secret@app.example.org/callback",
      // A browser reads the host as other.example, and the rest as the path.
      "https://other.example\\@app.example.test/cb",
      "https://app.example.test%5c@other.example/cb",
      "javascript:alert(1)",
      "app.example.org/callback",
      "https://",
      `https://app.example.org/${"a".repeat(2_000)}`,
      "",
    ]) {
      expect(isRedirectAddress(address), address).toBe(false);
    }
  });

  it("is typed one per line, blanks and repeats left out", () => {
    expect(
      redirectAddresses(
        " https://app.example.org/a \r\n\nhttps://app.example.org/b\nhttps://app.example.org/a\n",
      ),
    ).toEqual(["https://app.example.org/a", "https://app.example.org/b"]);
    expect(redirectAddresses(" \n ")).toEqual([]);
  });
});
