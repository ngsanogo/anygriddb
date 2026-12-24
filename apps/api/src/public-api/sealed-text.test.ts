import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { keyRing } from "../auth/key-ring.js";
import { openSealedText, sealText } from "./sealed-text.js";

const keys = keyRing(randomBytes(32));

describe("a text sealed for a later call", () => {
  it("is opened by the use it was sealed for", () => {
    const text = sealText(keys, "list-cursor", "a.b");
    expect(openSealedText(keys, "list-cursor", text)).toBe("a.b");
  });

  it("is not opened for another use, by another key, or once changed", () => {
    const text = sealText(keys, "list-cursor", "page");
    const mac = text.slice(text.lastIndexOf(".") + 1);
    expect(openSealedText(keys, "changes-cursor", text)).toBeUndefined();
    expect(
      openSealedText(keyRing(randomBytes(32)), "list-cursor", text),
    ).toBeUndefined();
    expect(openSealedText(keys, "list-cursor", `pages.${mac}`)).toBeUndefined();
    // A signature written another way is not the one that was given.
    expect(openSealedText(keys, "list-cursor", `${text}=`)).toBeUndefined();
    expect(openSealedText(keys, "list-cursor", "page")).toBeUndefined();
    expect(openSealedText(keys, "list-cursor", `.${mac}`)).toBeUndefined();
    expect(openSealedText(keys, "list-cursor", "page.")).toBeUndefined();
    // Nothing, signed: it holds nothing to give back.
    expect(
      openSealedText(keys, "list-cursor", sealText(keys, "list-cursor", "")),
    ).toBeUndefined();
  });
});
