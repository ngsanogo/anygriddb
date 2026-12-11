import { describe, expect, it } from "vitest";
import { journeyAddress } from "./journey-address";

/** The 64 bits the instance counts an IPv6 client by. */
const network = (address: string) => address.split(":").slice(0, 4).join(":");

describe("the address a journey is played from", () => {
  it("is an IPv6 address of the documentation range", () => {
    expect(journeyAddress("a1b2c3d4e5f60718-9a8b7c6d5e4f3021", 0)).toMatch(
      /^2001:db8:[0-9a-f]{1,4}:[0-9a-f]{1,4}::1$/,
    );
  });

  it("is the same each time it is asked for one play of a journey", () => {
    expect(journeyAddress("a1b2c3d4e5f60718-9a8b7c6d5e4f3021", 2)).toBe(
      journeyAddress("a1b2c3d4e5f60718-9a8b7c6d5e4f3021", 2),
    );
  });

  it("is counted apart from another journey's, and from its own next play", () => {
    const ids = Array.from(
      { length: 300 },
      (_, index) => `${(index * 2654435761).toString(16)}-${String(index)}`,
    );
    const networks = new Set(
      ids.flatMap((id) =>
        [0, 1, 2].map((play) => network(journeyAddress(id, play))),
      ),
    );
    expect(networks.size).toBe(900);
  });

  it("never leaves the range, whatever names the journey", () => {
    for (const id of ["", "é", "x".repeat(500), "🙂 a journey"]) {
      expect(journeyAddress(id, 9)).toMatch(
        /^2001:db8:[0-9a-f]{1,4}:[0-9a-f]{1,4}::1$/,
      );
    }
  });
});
