import { describe, expect, it } from "vitest";
import { inTurn, withChoice } from "./in-turn";

describe("inTurn", () => {
  it("keeps both of two changes asked before the first is saved", async () => {
    let saved: string[] = [];
    const run = inTurn();
    const choose = (item: string, chosen: boolean) =>
      run(async () => {
        const next = withChoice(saved, item, chosen);
        await new Promise((resolve) => setTimeout(resolve, 1));
        saved = next;
      });
    await Promise.all([choose("email", true), choose("digest", true)]);
    expect(saved).toEqual(["email", "digest"]);
    await Promise.all([choose("email", false), choose("in_app", true)]);
    expect(saved).toEqual(["digest", "in_app"]);
  });

  it("goes on after one that failed, which its caller hears of", async () => {
    const run = inTurn();
    const failed = run(() => Promise.reject(new Error("refused")));
    const next = run(() => Promise.resolve("saved"));
    await expect(failed).rejects.toThrow("refused");
    await expect(next).resolves.toBe("saved");
  });
});

describe("withChoice", () => {
  it("adds once, and takes out", () => {
    expect(withChoice(["a", "b"], "a", true)).toEqual(["b", "a"]);
    expect(withChoice(["a", "b"], "a", false)).toEqual(["b"]);
    expect(withChoice(["a"], "c", false)).toEqual(["a"]);
  });
});
