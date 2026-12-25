import { describe, expect, it, vi } from "vitest";
import { proposalAudience } from "./proposal-audience.js";

describe("who is told that a change waits on a row", () => {
  it("is everyone who may write it, while they are few enough", async () => {
    const managers = vi.fn(() => Promise.resolve(["m"]));
    expect(await proposalAudience(["b", "a"], managers, 2)).toEqual(["b", "a"]);
    expect(managers).not.toHaveBeenCalled();
  });

  it("is the base's managers past that, the same ones each time, and no more", async () => {
    const managers = () => Promise.resolve(["m3", "m1", "m2"]);
    expect(await proposalAudience(["a", "b", "c"], managers, 2)).toEqual([
      "m1",
      "m2",
    ]);
    expect(
      await proposalAudience(["a", "b", "c"], () => Promise.resolve([]), 2),
    ).toEqual([]);
  });
});
