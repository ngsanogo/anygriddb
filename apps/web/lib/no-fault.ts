import type { MessageDescriptor } from "@lingui/core";

/**
 * What an action throws to stop without anything having failed: a refusal
 * the page words itself, a file the server would not take, a step its
 * person gave up. It is said where it is caught, and told to nobody: the
 * page's reporter leaves it out (`report-failure.ts`).
 */
export class NoFault extends Error {}

/** One that brings its own sentence, which `useErrorText` says. */
export class SaidNoFault extends NoFault {
  constructor(readonly said: MessageDescriptor) {
    super(said.message ?? "");
    this.name = "SaidNoFault";
  }
}
