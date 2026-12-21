import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { oncePerBurst } from "./once-per-burst";

describe("oncePerBurst", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs once for the calls of a burst, a delay after the first", () => {
    const run = vi.fn();
    const burst = oncePerBurst(run, 2000);
    burst.soon();
    vi.advanceTimersByTime(1500);
    burst.soon();
    burst.soon();
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(run).toHaveBeenCalledTimes(1);
    // Nothing more to run: the burst is over.
    vi.advanceTimersByTime(10_000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("runs again for what comes after it ran", () => {
    const run = vi.fn();
    const burst = oncePerBurst(run, 2000);
    burst.soon();
    vi.advanceTimersByTime(2000);
    burst.soon();
    vi.advanceTimersByTime(2000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("waits for a read under way, then reads once more for what came meanwhile", async () => {
    let finish: () => void = () => undefined;
    const run = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const burst = oncePerBurst(run, 500);
    burst.soon();
    vi.advanceTimersByTime(500);
    expect(run).toHaveBeenCalledTimes(1);
    // Thirty changes while the read is on its way: none starts a read
    // beside it.
    for (let change = 0; change < 30; change += 1) burst.soon();
    vi.advanceTimersByTime(10_000);
    expect(run).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(500);
    expect(run).toHaveBeenCalledTimes(2);
    finish();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("goes on after a read that failed", async () => {
    const run = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("read failed"))
      .mockResolvedValue(undefined);
    const burst = oncePerBurst(run, 500);
    burst.soon();
    await vi.advanceTimersByTimeAsync(500);
    burst.soon();
    await vi.advanceTimersByTimeAsync(500);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("runs nothing once cancelled, and starts again when asked", () => {
    const run = vi.fn();
    const burst = oncePerBurst(run, 2000);
    burst.soon();
    burst.cancel();
    vi.advanceTimersByTime(5000);
    expect(run).not.toHaveBeenCalled();
    burst.soon();
    vi.advanceTimersByTime(2000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
