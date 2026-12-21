import { describe, expect, it, vi } from "vitest";
import { actOnce } from "./act";
import { SubmitGuard } from "./submit-guard";

function pending() {
  let finish: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return { promise, finish };
}

describe("actOnce", () => {
  it("runs the action, then reads the page again, and says it went through", async () => {
    const guard = new SubmitGuard();
    const order: string[] = [];
    const say = vi.fn();
    const done = await actOnce(
      (send) => guard.run(send),
      () => Promise.resolve(order.push("action")),
      () => Promise.resolve(order.push("after")),
      say,
    );
    expect(done).toBe(true);
    expect(order).toEqual(["action", "after"]);
    expect(say).not.toHaveBeenCalled();
  });

  it("drops a second click while the first is under way", async () => {
    const guard = new SubmitGuard();
    const { promise, finish } = pending();
    const action = vi.fn(() => promise);
    const first = actOnce(
      (send) => guard.run(send),
      action,
      undefined,
      vi.fn(),
    );
    const second = actOnce(
      (send) => guard.run(send),
      action,
      undefined,
      vi.fn(),
    );
    expect(await second).toBe(false);
    finish();
    expect(await first).toBe(true);
    expect(action).toHaveBeenCalledOnce();
  });

  it("says a refusal, reads nothing again, and takes the next click", async () => {
    const guard = new SubmitGuard();
    const refused = new Error("refused");
    const say = vi.fn();
    const after = vi.fn(() => Promise.resolve());
    const done = await actOnce(
      (send) => guard.run(send),
      () => Promise.reject(refused),
      after,
      say,
    );
    expect(done).toBe(false);
    expect(say).toHaveBeenCalledWith(refused);
    expect(after).not.toHaveBeenCalled();
    const action = vi.fn(() => Promise.resolve());
    expect(
      await actOnce((send) => guard.run(send), action, undefined, say),
    ).toBe(true);
    expect(action).toHaveBeenCalledOnce();
  });
});
