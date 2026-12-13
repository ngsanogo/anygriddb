/**
 * Whether a source's replica is asked. One that stops answering without
 * closing anything, behind a firewall or frozen, would make each read of a
 * page wait the whole time to connect before it goes to the primary. So it is
 * left alone for a while, its reads going to the primary at once; the first
 * read after that has it tried beside it, and nobody waits for the answer.
 */

/** How long a replica that did not answer is left alone. */
const REST_MS = 30_000;

export class ReplicaWatch {
  /** When it may be tried again; null while it answers. */
  private retryAt: number | null = null;
  private trying = false;

  /** `reach` connects to the replica, and fails when it does not answer. */
  constructor(private readonly reach: () => Promise<unknown>) {}

  /** Whether a read goes to the replica. */
  asked(): boolean {
    if (this.retryAt === null) return true;
    if (!this.trying && Date.now() >= this.retryAt) void this.tryAgain();
    return false;
  }

  /** It did not answer a read. */
  silent(): void {
    this.retryAt = Date.now() + REST_MS;
  }

  private async tryAgain(): Promise<void> {
    this.trying = true;
    try {
      await this.reach();
      this.retryAt = null;
    } catch {
      this.silent();
    }
    this.trying = false;
  }
}
