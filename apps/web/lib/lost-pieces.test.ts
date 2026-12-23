import { describe, expect, it, vi } from "vitest";
import { LostPieces, type Host } from "./lost-pieces";

/** A page whose server answers or not, with a clock that `pause` moves. */
function pageWith(options: { answers: boolean; storage?: "refused" }) {
  const kept = new Map<string, string>();
  const state = { answers: options.answers, now: 1_000_000 };
  const reload = vi.fn();
  const host: Host = {
    answers: () => Promise.resolve(state.answers),
    reload,
    now: () => state.now,
    pause: (ms) => {
      state.now += ms;
      return Promise.resolve();
    },
    storage: () => {
      if (options.storage === "refused") throw new Error("refused");
      return {
        getItem: (key) => kept.get(key) ?? null,
        setItem: (key, value) => void kept.set(key, value),
      };
    },
  };
  return { host, state, reload, pieces: new LostPieces(host) };
}

const missing = () => new TypeError("Failed to fetch a module");

describe("a piece of the app that did not come", () => {
  it("reloads the page once when the server answers: it was updated", async () => {
    const { host, state, reload, pieces } = pageWith({ answers: true });
    const [one, two] = [missing(), missing()];
    pieces.lost(one);
    pieces.lost(two);
    expect(await pieces.fateOf(one)).toBe("reload");
    // Lost with it: the same reload serves both.
    expect(await pieces.fateOf(two)).toBe("reload");
    expect(reload).toHaveBeenCalledTimes(1);

    // The page reloaded, and the piece is still missing: said, not again.
    state.now += 6_000;
    const after = new LostPieces(host);
    const again = missing();
    after.lost(again);
    expect(await after.fateOf(again)).toBe("leave");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("keeps the page while the server is away, and reloads it once back", async () => {
    const { state, reload, pieces } = pageWith({ answers: false });
    const piece = missing();
    pieces.lost(piece);
    expect(await pieces.fateOf(piece)).toBe("wait");
    expect(await pieces.reloadIfBack()).toBe(false);
    expect(reload).not.toHaveBeenCalled();

    const here = new AbortController();
    const waited = pieces.reloadOnceBack(here.signal);
    await Promise.resolve();
    expect(reload).not.toHaveBeenCalled();
    state.answers = true;
    await waited;
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload for someone who went elsewhere", async () => {
    const { state, reload, pieces } = pageWith({ answers: false });
    const here = new AbortController();
    const waited = pieces.reloadOnceBack(here.signal);
    here.abort();
    state.answers = true;
    await waited;
    expect(reload).not.toHaveBeenCalled();
  });

  it("leaves alone a piece that failed as the page began to leave", async () => {
    const { reload, pieces } = pageWith({ answers: false });
    const piece = missing();
    pieces.leaving();
    pieces.lost(piece);
    expect(await pieces.fateOf(piece)).toBe("leave");
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload on its own in a tab that cannot remember it did", async () => {
    const { reload, pieces } = pageWith({ answers: true, storage: "refused" });
    const piece = missing();
    pieces.lost(piece);
    expect(await pieces.fateOf(piece)).toBe("leave");
    expect(reload).not.toHaveBeenCalled();
    // Someone who asks for it is served.
    expect(await pieces.reloadIfBack()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("knows a failure that is no lost piece", () => {
    const { pieces } = pageWith({ answers: true });
    pieces.lost("a word");
    expect(pieces.fateOf("a word")).toBeUndefined();
    expect(pieces.fateOf(new Error("drawing failed"))).toBeUndefined();
  });
});
