import { describe, expect, it } from "vitest";
import { languageToTell } from "./session";

describe("the language the app tells the server", () => {
  it("is the app's once a session keeps another, or none", () => {
    expect(languageToTell({ locale: null }, "fr")).toBe("fr");
    expect(languageToTell({ locale: "en" }, "de")).toBe("de");
  });

  it("is nothing while signed out, unknown, or already kept", () => {
    expect(languageToTell(null, "fr")).toBeNull();
    expect(languageToTell(undefined, "fr")).toBeNull();
    expect(languageToTell({ locale: "fr" }, "fr")).toBeNull();
  });
});
