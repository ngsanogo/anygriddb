import { describe, expect, it } from "vitest";
import { failedRead } from "./failed-read";

describe("failedRead", () => {
  const refused = new Error("refused");

  it("keeps what every read gave when one fails again", () => {
    expect(
      failedRead([
        { error: null, data: { a: 1 } },
        { error: refused, data: { b: 2 } },
      ]),
    ).toEqual({ error: refused, kept: true });
  });

  it("says a read that has nothing to show, and nothing when all went through", () => {
    expect(
      failedRead([
        { error: null, data: { a: 1 } },
        { error: refused, data: undefined },
      ]),
    ).toEqual({ error: refused, kept: false });
    expect(failedRead([{ error: null, data: 0 }])).toBeNull();
  });
});
