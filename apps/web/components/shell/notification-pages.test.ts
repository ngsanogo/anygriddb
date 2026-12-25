import { describe, expect, it } from "vitest";
import { firstOfEarlier, latestPage } from "./notification-pages";

const page = (...ids: string[]) =>
  ({
    notifications: ids.map((id) => ({ id })),
    unread: 0,
    next: null,
  }) as never;

describe("the bell's list", () => {
  it("goes back to its latest page alone, and to nothing when never read", () => {
    const held = {
      pages: [page("5", "4"), page("3", "2"), page("1")],
      pageParams: [null, "4", "2"],
    };
    expect(latestPage(held)).toEqual({
      pages: [page("5", "4")],
      pageParams: [null],
    });
    expect(latestPage(undefined)).toBeUndefined();
  });

  it("gives the keyboard to the first of each earlier page, never of the latest", () => {
    expect([...firstOfEarlier([page("5", "4")])]).toEqual([]);
    expect([
      ...firstOfEarlier([page("5", "4"), page("3", "2"), page("1")]),
    ]).toEqual(["3", "1"]);
    // What it listed may be gone by the time it is read again.
    expect([...firstOfEarlier([page("5"), page()])]).toEqual([]);
  });
});
