import { describe, expect, it } from "vitest";
import { atMinute } from "./schedule-time";

describe("atMinute", () => {
  it("gives the time of an hourly run another minute", () => {
    expect(atMinute("08:00", 5)).toBe("08:05");
    expect(atMinute("08:15", 59)).toBe("08:59");
  });

  it("keeps a minute a clock has, whatever is typed", () => {
    expect(atMinute("08:15", 75)).toBe("08:59");
    expect(atMinute("08:15", -1)).toBe("08:00");
    expect(atMinute("08:15", Number.NaN)).toBe("08:00");
  });
});
