import { describe, expect, it } from "vitest";
import { StepGivenUp, UndoStack, type UndoEntry } from "./undo-stack";

/** An entry that writes what it does into `log`. */
function entry(
  log: string[],
  name: string,
  settled?: Promise<boolean>,
): UndoEntry {
  return {
    label: name,
    undo: () => {
      log.push(`undo ${name}`);
      return Promise.resolve();
    },
    redo: () => {
      log.push(`redo ${name}`);
      return Promise.resolve();
    },
    ...(settled ? { settled } : {}),
  };
}

/**
 * An entry whose undo and redo wait until `release` is called, and no
 * longer once `free` is.
 */
function slow(log: string[], name: string) {
  let held = true;
  let release: () => void = () => undefined;
  const waiting = () =>
    held
      ? new Promise<void>((resolve) => {
          release = resolve;
        })
      : Promise.resolve();
  const step: UndoEntry = {
    label: name,
    undo: async () => {
      await waiting();
      log.push(`undo ${name}`);
    },
    redo: async () => {
      await waiting();
      log.push(`redo ${name}`);
    },
  };
  return {
    step,
    release: () => release(),
    free: () => {
      held = false;
    },
  };
}

/** An entry whose save waits until `save` says whether it was applied. */
function saving(log: string[], name: string) {
  let save: (applied: boolean) => void = () => undefined;
  const settled = new Promise<boolean>((resolve) => {
    save = resolve;
  });
  return {
    step: entry(log, name, settled),
    save: (applied: boolean) => save(applied),
  };
}

/** Lets the stack's queued work reach its next wait. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A stack holding one step, "tags", whose undo and redo wait. */
function withSlowTags() {
  const log: string[] = [];
  const stack = new UndoStack(() => undefined);
  const tags = slow(log, "tags");
  stack.push(tags.step);
  return { log, stack, tags };
}

describe("UndoStack, a step undone from its own notice", () => {
  /** A step kept between one before it and one after it. */
  const between = (before: string[], after: string[]) => {
    const log: string[] = [];
    const stack = new UndoStack(() => undefined);
    const step = entry(log, "delete");
    for (const name of before) stack.push(entry(log, name));
    stack.push(step);
    for (const name of after) stack.push(entry(log, name));
    return { log, stack, step };
  };

  it("leaves the step before it to the next undo, and can be redone", async () => {
    const { log, stack, step } = between(["edit"], []);
    await stack.undoStep(step);
    await stack.redo();
    await stack.undoStep(step);
    await stack.undo();
    expect(log).toEqual([
      "undo delete",
      "redo delete",
      "undo delete",
      "undo edit",
    ]);
  });

  it("undoes that step under those made since, which stay", async () => {
    const { log, stack, step } = between([], ["edit"]);
    await stack.undoStep(step);
    await stack.undo();
    await expect(stack.undo()).resolves.toBeUndefined();
    expect(log).toEqual(["undo delete", "undo edit"]);
  });

  it("does nothing once the step was undone otherwise", async () => {
    const { log, stack, step } = between(["edit"], []);
    await stack.undo();
    await expect(stack.undoStep(step)).resolves.toBeUndefined();
    expect(log).toEqual(["undo delete"]);
  });

  it("puts the step back in its place when it is given up", async () => {
    const { log, stack, step } = between(["edit"], ["link"]);
    const undo = step.undo;
    step.undo = () => Promise.reject(new StepGivenUp());
    await expect(stack.undoStep(step)).resolves.toBeUndefined();
    step.undo = undo;
    await stack.undo();
    await stack.undo();
    await stack.undo();
    expect(log).toEqual(["undo link", "undo delete", "undo edit"]);
  });
});

describe("UndoStack, a step made while another is undone or redone", () => {
  it("lies above the step redone meanwhile, and is undone first", async () => {
    const { log, stack, tags } = withSlowTags();
    const undone = stack.undo();
    await settle();
    tags.release();
    await undone;
    // Ctrl Y, then a link chosen before the redo is saved.
    const redone = stack.redo();
    await settle();
    stack.push(entry(log, "link"));
    tags.release();
    await redone;
    tags.free();
    await expect(stack.undo()).resolves.toMatchObject({ label: "link" });
    expect(log).toEqual(["undo tags", "redo tags", "undo link"]);
  });

  it("clears what could be redone, the step undone meanwhile included", async () => {
    const { log, stack, tags } = withSlowTags();
    const undone = stack.undo();
    await settle();
    stack.push(entry(log, "link"));
    tags.release();
    await undone;
    tags.free();
    await expect(stack.redo()).resolves.toBeUndefined();
    await expect(stack.undo()).resolves.toMatchObject({ label: "link" });
    expect(log).toEqual(["undo tags", "undo link"]);
  });

  it.each([
    [
      "is not undone in place of a step asked for whose save failed",
      ["a"],
      "a",
    ],
    [
      "is left alone when nothing lay under the step whose save failed",
      [],
      undefined,
    ],
  ])("%s", async (_, under, first) => {
    const log: string[] = [];
    const stack = new UndoStack(() => undefined);
    for (const name of under) stack.push(entry(log, name));
    const b = saving(log, "b");
    stack.push(b.step);
    const undone = stack.undo();
    await settle();
    stack.push(entry(log, "c"));
    b.save(false);
    expect((await undone)?.label).toBe(first);
    await expect(stack.undo()).resolves.toMatchObject({ label: "c" });
    expect(log).toEqual([...under.map((name) => `undo ${name}`), "undo c"]);
  });
});

describe("UndoStack", () => {
  it("undoes an edit still being saved once it is, and redoes it in order", async () => {
    const log: string[] = [];
    const stack = new UndoStack(() => undefined);
    stack.push(entry(log, "a"));
    const b = saving(log, "b");
    stack.push(b.step);
    // Ctrl Z, then Ctrl Y, before the edit is saved.
    const undone = stack.undo();
    const redone = stack.redo();
    await Promise.resolve();
    expect(log).toEqual([]);
    b.save(true);
    await expect(undone).resolves.toMatchObject({ label: "b" });
    await expect(redone).resolves.toMatchObject({ label: "b" });
    expect(log).toEqual(["undo b", "redo b"]);
  });

  it("passes over an edit whose save failed, and has nothing past the first", async () => {
    const log: string[] = [];
    const sizes: number[] = [];
    const stack = new UndoStack((next) => sizes.push(next.past));
    stack.push(entry(log, "a"));
    stack.push(entry(log, "failed", Promise.resolve(false)));
    await expect(stack.undo()).resolves.toMatchObject({ label: "a" });
    await expect(stack.undo()).resolves.toBeUndefined();
    expect(log).toEqual(["undo a"]);
    expect(sizes.at(-1)).toBe(0);
  });

  it("drops a step whose undo failed, so the one before still undoes", async () => {
    const log: string[] = [];
    const stack = new UndoStack(() => undefined);
    stack.push({
      label: "a",
      undo: () => {
        log.push("undo a");
        return Promise.resolve();
      },
      redo: () => Promise.resolve(),
    });
    stack.push({
      label: "b",
      undo: () => Promise.reject(new Error("row locked")),
      redo: () => Promise.resolve(),
    });
    await expect(stack.undo()).rejects.toThrow("row locked");
    await expect(stack.undo()).resolves.toMatchObject({ label: "a" });
    expect(log).toEqual(["undo a"]);
  });

  it("keeps a step whose undo or redo failed, when asked to", async () => {
    const log: string[] = [];
    let failUndo = true;
    let failRedo = true;
    const stack = new UndoStack(() => undefined, { keepFailed: true });
    stack.push({
      label: "a",
      undo: () => {
        if (failUndo) return Promise.reject(new Error("undo failed"));
        log.push("undo");
        return Promise.resolve();
      },
      redo: () => {
        if (failRedo) return Promise.reject(new Error("redo failed"));
        log.push("redo");
        return Promise.resolve();
      },
    });
    await expect(stack.undo()).rejects.toThrow("undo failed");
    expect(log).toEqual([]);
    failUndo = false;
    await expect(stack.undo()).resolves.toMatchObject({ label: "a" });
    await expect(stack.redo()).rejects.toThrow("redo failed");
    expect(log).toEqual(["undo"]);
    failRedo = false;
    await expect(stack.redo()).resolves.toMatchObject({ label: "a" });
    expect(log).toEqual(["undo", "redo"]);
  });

  it("keeps a step the person gave up, and reports nothing", async () => {
    const log: string[] = [];
    const sizes: Array<{ past: number; future: number }> = [];
    let answered = false;
    const stack = new UndoStack((next) => sizes.push(next));
    // A step that asks why before it writes: unanswered, it does nothing.
    const asks = () => {
      if (!answered) return Promise.reject(new StepGivenUp());
      log.push("done");
      return Promise.resolve();
    };
    stack.push({ label: "a", undo: asks, redo: asks });
    await expect(stack.undo()).resolves.toBeUndefined();
    expect(sizes.at(-1)).toEqual({ past: 1, future: 0 });
    answered = true;
    await expect(stack.undo()).resolves.toMatchObject({ label: "a" });
    answered = false;
    await expect(stack.redo()).resolves.toBeUndefined();
    expect(sizes.at(-1)).toEqual({ past: 0, future: 1 });
    expect(log).toEqual(["done"]);
  });
});
