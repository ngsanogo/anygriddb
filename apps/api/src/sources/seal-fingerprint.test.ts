import { describe, expect, it } from "vitest";
import { sealFingerprintShown } from "./seal-fingerprint.js";

const DIGEST = "ab".repeat(32);

describe("a seal's fingerprint", () => {
  it("is shown when the reader may see every sealed field", () => {
    expect(sealFingerprintShown(DIGEST, ["salary", "team"], () => false)).toBe(
      DIGEST,
    );
    expect(sealFingerprintShown(null, ["salary"], () => false)).toBeNull();
  });

  it("is withheld when a sealed field is hidden", () => {
    expect(
      sealFingerprintShown(
        DIGEST,
        ["salary", "team"],
        (name) => name === "salary",
      ),
    ).toBeNull();
  });

  it("is withheld when the fields it sealed are not known", () => {
    expect(sealFingerprintShown(DIGEST, [], () => false)).toBeNull();
  });
});
