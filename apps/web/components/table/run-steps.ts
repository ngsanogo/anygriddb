/**
 * A run's steps as the log stores them: each one's path and kind, whether
 * it held, and why it failed. Values of a row and secrets never belong
 * here; the engine does not put them on a step.
 */

export type RunStepShown = {
  type: string;
  ok: boolean;
  error?: string;
  /** What an import wrote and refused, as `importReport` reads it. */
  report?: Record<string, unknown>;
};

/** Steps the runs query returned, ignoring anything that is not a step. */
export function readRunSteps(steps: unknown): RunStepShown[] {
  if (!Array.isArray(steps)) return [];
  return steps.flatMap((step) => {
    if (!step || typeof step !== "object") return [];
    const { type, ok, error, report } = step as {
      type?: unknown;
      ok?: unknown;
      error?: unknown;
      report?: unknown;
    };
    if (typeof type !== "string" || typeof ok !== "boolean") return [];
    return [
      {
        type,
        ok,
        ...(typeof error === "string" && error.length > 0 ? { error } : {}),
        ...(report && typeof report === "object"
          ? { report: report as Record<string, unknown> }
          : {}),
      },
    ];
  });
}

/**
 * `1.update_record`, `2.branch:then`, `2[1].3.send_email`: the place in
 * the list, the action's kind, and what the kind recorded after a colon.
 */
export function stepPlaceAndKind(type: string): {
  place: string;
  kind: string;
  detail: string | undefined;
} {
  const colon = type.indexOf(":");
  const body = colon === -1 ? type : type.slice(0, colon);
  const detail = colon === -1 ? undefined : type.slice(colon + 1);
  const dot = body.lastIndexOf(".");
  if (dot === -1) return { place: "", kind: body, detail };
  return { place: body.slice(0, dot), kind: body.slice(dot + 1), detail };
}
