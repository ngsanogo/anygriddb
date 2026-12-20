import { describe, expect, it } from "vitest";
import { bearerToken } from "./bearer.js";

describe("bearerToken", () => {
  it.each(["Bearer", "bearer", "BEARER"])(
    "reads a token after %s",
    (scheme) => {
      expect(bearerToken(`${scheme} ag_one`)).toBe("ag_one");
      expect(bearerToken(`${scheme}   ag_one `)).toBe("ag_one");
    },
  );

  it("reads none from another scheme, a scheme alone, or no header", () => {
    for (const header of [
      "Basic ag_one",
      "Bearerag_one",
      "Bearer",
      "ag_one",
      "",
      undefined,
    ]) {
      expect(bearerToken(header)).toBeUndefined();
    }
  });
});
