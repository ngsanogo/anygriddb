import { i18n } from "@lingui/core";
import { beforeAll, describe, expect, it } from "vitest";
import { rowRefused, sentences } from "./refusal-notice";

describe("rowRefused", () => {
  beforeAll(() => {
    i18n.loadAndActivate({ locale: "en", messages: {} });
  });

  it("names the row by its number, and says nothing without one", () => {
    expect(rowRefused(13)).toBe("Row 13 is the one refused.");
    expect(rowRefused(undefined)).toBeUndefined();
  });
});

describe("sentences", () => {
  it("writes those there are, one after the other", () => {
    expect(sentences("One.", undefined, false, "Two.")).toBe("One. Two.");
    expect(sentences(undefined, false)).toBeUndefined();
  });
});
