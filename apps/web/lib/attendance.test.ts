import { describe, expect, it } from "vitest";
import { Attendance } from "./attendance";

describe("who is at the page", () => {
  it("is someone for a while after their last sign, then nobody", () => {
    const page = new Attendance();
    page.sign(1_000);
    expect(page.isLeft(1_000)).toBe(false);
    expect(page.isLeft(91_000)).toBe(false);
    expect(page.isLeft(91_001)).toBe(true);
    page.sign(200_000);
    expect(page.isLeft(200_500)).toBe(false);
  });

  it("is not told by a page that watches for no sign", () => {
    const page = new Attendance();
    expect(page.isLeft(10_000_000)).toBe(false);
    page.sign(0);
    page.unwatched();
    expect(page.isLeft(10_000_000)).toBe(false);
  });
});
