import { describe, expect, it } from "vitest";
import { languageToTell } from "./session";

const FRENCH = { locale: "fr", settled: true } as const;

describe("the language the app tells the server without being asked", () => {
  it("is the one shown, for an account that keeps none", () => {
    expect(languageToTell({ locale: null }, FRENCH)).toBe("fr");
  });

  it("is nothing for an account that keeps one, the same or another", () => {
    expect(languageToTell({ locale: "fr" }, FRENCH)).toBeNull();
    expect(languageToTell({ locale: "en" }, FRENCH)).toBeNull();
  });

  it("is nothing while signed out, unknown, or shown for want of another", () => {
    expect(languageToTell(null, FRENCH)).toBeNull();
    expect(languageToTell(undefined, FRENCH)).toBeNull();
    expect(
      languageToTell({ locale: null }, { locale: "en", settled: false }),
    ).toBeNull();
  });
});
