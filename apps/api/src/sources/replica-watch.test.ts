import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReplicaWatch } from "./replica-watch.js";

describe("a replica that stops answering", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is asked as long as it answers", () => {
    const reach = vi.fn(() => Promise.resolve());
    const watch = new ReplicaWatch(reach);
    expect([watch.asked(), watch.asked()]).toEqual([true, true]);
    expect(reach).not.toHaveBeenCalled();
  });

  it("is left alone, then tried once beside the reads, and asked again once it answers", async () => {
    let answer: () => void = () => undefined;
    const reach = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          answer = resolve;
        }),
    );
    const watch = new ReplicaWatch(reach);
    watch.silent();
    vi.advanceTimersByTime(29_999);
    expect(watch.asked()).toBe(false);
    expect(reach).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    // Every read goes on to the primary while one attempt is under way.
    expect([watch.asked(), watch.asked()]).toEqual([false, false]);
    expect(reach).toHaveBeenCalledTimes(1);
    answer();
    await vi.waitFor(() => {
      expect(watch.asked()).toBe(true);
    });
  });

  it("is left alone again when it still does not answer", async () => {
    const reach = vi.fn(() => Promise.reject(new Error("no answer")));
    const watch = new ReplicaWatch(reach);
    watch.silent();
    for (const times of [1, 2]) {
      vi.advanceTimersByTime(30_000);
      expect(watch.asked()).toBe(false);
      expect(reach).toHaveBeenCalledTimes(times);
      await new Promise(setImmediate);
      // The attempt has failed: not tried again before its time.
      expect(watch.asked()).toBe(false);
      expect(reach).toHaveBeenCalledTimes(times);
    }
  });
});
