import { afterFailedLoad, type AfterFailedLoad } from "./load-failure";

/** How often a page whose code is missing asks whether the server is back. */
const ASK_AGAIN_MS = 3_000;
/** A server that takes longer to say it is there is not there yet. */
const ANSWER_WITHIN_MS = 5_000;

const RELOADED_KEY = "tableurdb_reloaded_for_update";

/** What this needs of the page: a test hands a stand-in. */
export type Host = {
  /** Whether the server answers. */
  answers: () => Promise<boolean>;
  reload: () => void;
  now: () => number;
  pause: (ms: number) => Promise<void>;
  /** The tab's own storage, which a browser may refuse. */
  storage: () => Pick<Storage, "getItem" | "setItem">;
};

/**
 * The pieces of the app that did not come: a page's code, an editor's.
 * Each has its fate, decided once by asking the server (`afterFailedLoad`),
 * and what is drawn in its place asks for it (`fateOf`): the app stays on
 * the screen either way, and is reloaded only for a page that needs it.
 */
export class LostPieces {
  private readonly fates = new WeakMap<object, Promise<AfterFailedLoad>>();
  private leavingAt = 0;
  private reloadingAt = 0;

  constructor(private readonly host: Host) {}

  /** The page begins to leave: what fails now fails for that. */
  leaving(): void {
    this.leavingAt = this.host.now();
  }

  /** A piece did not come, for this reason. */
  lost(reason: unknown): void {
    if (typeof reason !== "object" || reason === null) return;
    if (this.fates.has(reason)) return;
    this.fates.set(reason, this.decide(this.host.now()));
  }

  /** What becomes of the piece, or undefined when it is not one lost. */
  fateOf(reason: unknown): Promise<AfterFailedLoad> | undefined {
    if (typeof reason !== "object" || reason === null) return undefined;
    return this.fates.get(reason);
  }

  /** Reloads the page if the server answers, and says whether it does. */
  async reloadIfBack(): Promise<boolean> {
    if (!(await this.host.answers())) return false;
    this.remember();
    this.reload();
    return true;
  }

  /** Reloads the page once the server answers, unless given up before. */
  async reloadOnceBack(given: AbortSignal): Promise<void> {
    const givenUp = () => given.aborted;
    while (!givenUp()) {
      await this.host.pause(ASK_AGAIN_MS);
      if (givenUp()) return;
      const back = await this.host.answers();
      if (!back || givenUp()) continue;
      this.remember();
      this.reload();
      return;
    }
  }

  private async decide(failedAt: number): Promise<AfterFailedLoad> {
    const answers = await this.host.answers();
    // Several pieces of one page are lost together: one reload is theirs all.
    if (this.host.now() - this.reloadingAt < 5_000) return "reload";
    const fate = afterFailedLoad({
      answers,
      reloadedAt: this.reloadedAt(),
      leavingAt: this.leavingAt,
      now: failedAt,
    });
    if (fate !== "reload") return fate;
    // A tab that cannot remember it reloaded would do it again and again.
    if (!this.remember()) return "leave";
    this.reload();
    return "reload";
  }

  /** Notes that the tab reloads itself, and says whether it could. */
  private remember(): boolean {
    try {
      this.host.storage().setItem(RELOADED_KEY, String(this.host.now()));
      return true;
    } catch {
      return false;
    }
  }

  private reload(): void {
    this.reloadingAt = this.host.now();
    this.host.reload();
  }

  private reloadedAt(): number {
    try {
      return Number(this.host.storage().getItem(RELOADED_KEY) ?? 0);
    } catch {
      return 0;
    }
  }
}

export const lostPieces = new LostPieces({
  answers: async () => {
    try {
      const response = await window.fetch("/health", {
        cache: "no-store",
        signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
      });
      return response.ok;
    } catch {
      return false;
    }
  },
  reload: () => {
    window.location.reload();
  },
  now: Date.now,
  pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  storage: () => window.sessionStorage,
});
