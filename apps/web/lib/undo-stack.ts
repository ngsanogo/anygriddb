import { NoFault } from "./no-fault";

export type UndoEntry = {
  label: string;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  /**
   * Resolves once the change is saved: false when saving failed, which
   * leaves nothing to undo. Absent for a change already saved.
   */
  settled?: Promise<boolean>;
};

export type UndoSizes = { past: number; future: number };

/**
 * What a step throws when the person gave it up, by leaving unanswered a
 * question it asked: nothing failed, and the step stays where it was.
 */
export class StepGivenUp extends NoFault {
  constructor() {
    super("Step given up");
    this.name = "StepGivenUp";
  }
}

/**
 * Changes kept for this session, 100 deep. A change is kept as soon as it
 * is sent; undo waits for it to be saved and passes over one whose save
 * failed. Undo and redo run one after the other, in the order asked. A
 * change made while one of them runs comes after it: it lies above the
 * step redone, and the step undone cannot be redone past it.
 *
 * A step whose undoing or redoing fails is dropped, so the steps before it
 * can still be undone: a row locked or deleted since refuses for good.
 * With `keepFailed`, it stays where it was, to be tried again: a
 * dashboard's steps are writes of its own, refused only for a moment.
 * A step given up (`StepGivenUp`) stays too, and answers as if there had
 * been nothing to undo.
 */
export class UndoStack {
  private past: UndoEntry[] = [];
  private future: UndoEntry[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  /** Changes kept so far, to tell those made while a step ran. */
  private made = 0;

  constructor(
    private readonly onChange: (sizes: UndoSizes) => void,
    private readonly options: { keepFailed?: boolean } = {},
  ) {}

  push = (entry: UndoEntry): void => {
    this.past.push(entry);
    this.made += 1;
    if (this.past.length > 100) this.past.shift();
    this.future = [];
    this.changed();
  };

  undo = (): Promise<UndoEntry | undefined> =>
    this.run(async () => {
      const made = this.made;
      for (;;) {
        const at = this.under(made) - 1;
        if (at < 0) return undefined;
        const [entry] = this.past.splice(at, 1);
        if (!entry) return undefined;
        if (entry.settled && !(await entry.settled)) continue;
        return this.takeBack(entry, made, () => this.under(made));
      }
    });

  /**
   * Undoes one step wherever it stands, as the button of its own notice
   * does: nothing once it is undone, and the next undo passes to the step
   * before it.
   */
  undoStep = (entry: UndoEntry): Promise<UndoEntry | undefined> =>
    this.run(async () => {
      const at = this.past.indexOf(entry);
      if (at < 0) return undefined;
      this.past.splice(at, 1);
      return this.takeBack(entry, this.made, () => at);
    });

  /** Undoes a step taken off; one given up goes back where `place` says. */
  private async takeBack(
    entry: UndoEntry,
    made: number,
    place: () => number,
  ): Promise<UndoEntry | undefined> {
    try {
      await entry.undo();
    } catch (cause) {
      const givenUp = cause instanceof StepGivenUp;
      if (givenUp || this.options.keepFailed) {
        this.past.splice(place(), 0, entry);
      }
      if (givenUp) return undefined;
      throw cause;
    }
    // A change made meanwhile left nothing to redo, this step included.
    if (this.made === made) this.future.push(entry);
    return entry;
  }

  redo = (): Promise<UndoEntry | undefined> =>
    this.run(async () => {
      const made = this.made;
      const entry = this.future.pop();
      if (!entry) return undefined;
      try {
        await entry.redo();
      } catch (cause) {
        const givenUp = cause instanceof StepGivenUp;
        if ((givenUp || this.options.keepFailed) && this.made === made) {
          this.future.push(entry);
        }
        if (givenUp) return undefined;
        throw cause;
      }
      this.past.splice(this.under(made), 0, entry);
      if (this.past.length > 100) this.past.shift();
      return entry;
    });

  /** Where a step ran from: under the changes made since `made` was read. */
  private under(made: number): number {
    return Math.max(0, this.past.length - (this.made - made));
  }

  private run<T>(step: () => Promise<T>): Promise<T> {
    const next = this.queue.then(step).finally(() => this.changed());
    this.queue = next.catch(() => undefined);
    return next;
  }

  private changed(): void {
    this.onChange({ past: this.past.length, future: this.future.length });
  }
}
