import { describe, expect, it } from "vitest";
import { mayDraw } from "./drawn-together";

describe("mayDraw", () => {
  it("draws once every first read came", () => {
    expect(mayDraw({ loading: false, late: false, drawnBefore: false })).toBe(
      true,
    );
  });

  it("holds the parts back while one read is on its way", () => {
    expect(mayDraw({ loading: true, late: false, drawnBefore: false })).toBe(
      false,
    );
  });

  it("draws what came once the wait is long enough", () => {
    expect(mayDraw({ loading: true, late: true, drawnBefore: false })).toBe(
      true,
    );
  });

  it("stays drawn when a read starts again", () => {
    expect(mayDraw({ loading: true, late: false, drawnBefore: true })).toBe(
      true,
    );
  });
});
