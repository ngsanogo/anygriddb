import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toldOf } from "./session-activity";

describe("telling the server that someone is at work", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("tells of the first sign at once", () => {
    const tell = vi.fn();
    toldOf(tell, 1_000).seen();
    expect(tell).toHaveBeenCalledOnce();
  });

  it("tells once in a while, however much is typed", () => {
    const tell = vi.fn();
    const told = toldOf(tell, 1_000);
    for (let key = 0; key < 50; key += 1) {
      told.seen();
      vi.advanceTimersByTime(100);
    }
    // At 0, then at each second that followed a sign.
    expect(tell).toHaveBeenCalledTimes(6);
  });

  it("tells of the last sign, and says nothing once nobody is there", () => {
    const tell = vi.fn();
    const told = toldOf(tell, 1_000);
    told.seen();
    vi.advanceTimersByTime(300);
    told.seen();
    expect(tell).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(700);
    expect(tell).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(60_000);
    expect(tell).toHaveBeenCalledTimes(2);
    told.seen();
    expect(tell).toHaveBeenCalledTimes(3);
  });

  it("is silent once stopped, and starts again", () => {
    const tell = vi.fn();
    const told = toldOf(tell, 1_000);
    told.seen();
    told.seen();
    told.stop();
    vi.advanceTimersByTime(5_000);
    expect(tell).toHaveBeenCalledOnce();
    told.seen();
    expect(tell).toHaveBeenCalledTimes(2);
  });
});
