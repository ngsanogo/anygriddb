/**
 * How long after the last sign of someone a page's call is still theirs:
 * longer than the page waits to tell the server of that sign
 * (`session-activity.ts`).
 */
const ATTENDED_FOR = 90_000;

/**
 * Whether someone is at the page, by the last sign they gave. A page that
 * watches for none (one drawn without the shell) knows nothing of it, and
 * its calls are taken for theirs.
 */
export class Attendance {
  private last: number | null = null;

  sign(now = Date.now()): void {
    this.last = now;
  }

  /** The page watches no longer. */
  unwatched(): void {
    this.last = null;
  }

  isLeft(now = Date.now()): boolean {
    return this.last !== null && now - this.last > ATTENDED_FOR;
  }
}

/** One per tab. */
export const attendance = new Attendance();
