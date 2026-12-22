import { describe, expect, it } from "vitest";
import { bearerToken } from "./bearer.js";

describe("bearerToken", () => {
  it.each(["Bearer", "bearer", "BEARER"])(
    "reads a token after %s",
    (scheme) => {
      expect(bearerToken(`${scheme} tdb_one`)).toBe("tdb_one");
      expect(bearerToken(`${scheme}   tdb_one `)).toBe("tdb_one");
    },
  );

  it("reads none from another scheme, a scheme alone, or no header", () => {
    for (const header of [
      "Basic tdb_one",
      "Bearertdb_one",
      "Bearer",
      "tdb_one",
      "",
      undefined,
    ]) {
      expect(bearerToken(header)).toBeUndefined();
    }
  });
});
