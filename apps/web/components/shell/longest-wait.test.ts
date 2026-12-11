import { describe, expect, it } from "vitest";
import { longestWait } from "./longest-wait";

describe("longestWait", () => {
  it("writes the wait in the largest unit that holds it whole", () => {
    expect(longestWait("1440")).toEqual({ days: 1 });
    expect(longestWait("10080")).toEqual({ days: 7 });
    expect(longestWait("60")).toEqual({ hours: 1 });
    expect(longestWait("2160")).toEqual({ hours: 36 });
    expect(longestWait("90")).toEqual({ minutes: 90 });
  });

  it("knows no wait in a notice that kept none", () => {
    expect(longestWait(undefined)).toBeNull();
    expect(longestWait("")).toBeNull();
    expect(longestWait("0")).toBeNull();
    expect(longestWait("1.5")).toBeNull();
    expect(longestWait("an hour")).toBeNull();
  });
});
