import { describe, expect, it } from "vitest";
import { lastCursor, trailCursorSchema } from "./trail-cursor.js";

const ID = "01a25a5f-d03b-7df8-99ce-debf70c822ec";
const EARLIER = "01a25a5f-d03b-7b03-8ac4-21c904316915";

describe("a trail's cursor", () => {
  it("names a page's last event, its instant to the microsecond, and reads back", () => {
    const cursor = lastCursor([
      { occurredExact: "2026-12-09T10:00:00.000001Z", id: EARLIER },
      { occurredExact: "2026-12-09T10:00:00.123456Z", id: ID },
    ]);
    expect(cursor).toBe(`2026-12-09T10:00:00.123456Z~${ID}`);
    expect(trailCursorSchema.parse(cursor)).toEqual({
      at: "2026-12-09T10:00:00.123456Z",
      id: ID,
    });
    expect(lastCursor([])).toBeNull();
  });

  it("refuses an instant alone, a millisecond, and anything after the id", () => {
    for (const text of [
      "2026-12-09T10:00:00.123Z",
      `2026-12-09T10:00:00.123Z~${ID}`,
      `2026-12-09T10:00:00.123456Z~${ID}' or true --`,
      `2026-12-09T10:00:00.123456Z~${ID.toUpperCase()}`,
    ]) {
      expect(trailCursorSchema.safeParse(text).success).toBe(false);
    }
  });
});
