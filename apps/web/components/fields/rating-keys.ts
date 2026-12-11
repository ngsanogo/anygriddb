/** Where the keyboard goes once a cell's rating is kept. */
export type RatingMove = "down" | "right" | "left";

export type RatingKeyAction =
  | { kind: "set"; value: number | null }
  | { kind: "commit"; move: RatingMove }
  | { kind: "cancel" };

/**
 * What a key does to a rating that takes the keyboard. The arrows, Home,
 * End and the digits set it, 0 clears it. Enter and Tab keep it and
 * Escape gives it up only where it is an editor that ends (a cell's):
 * in a form they are the page's, and Tab goes on to the next field.
 */
export function ratingKeyAction(
  press: { key: string; shiftKey: boolean },
  state: {
    current: number;
    max: number;
    /** The rating ends an edit: Enter and Tab keep it. */
    commits: boolean;
    /** The rating ends an edit: Escape gives it up. */
    cancels: boolean;
  },
): RatingKeyAction | null {
  const { key } = press;
  const { current, max } = state;
  if (key === "Escape") return state.cancels ? { kind: "cancel" } : null;
  if (key === "Enter") {
    return state.commits ? { kind: "commit", move: "down" } : null;
  }
  if (key === "Tab") {
    return state.commits
      ? { kind: "commit", move: press.shiftKey ? "left" : "right" }
      : null;
  }
  if (key === "ArrowRight" || key === "ArrowUp") {
    return { kind: "set", value: Math.min(max, current + 1) };
  }
  if (key === "ArrowLeft" || key === "ArrowDown") {
    return { kind: "set", value: Math.max(0, current - 1) };
  }
  if (key === "Home") return { kind: "set", value: 0 };
  if (key === "End") return { kind: "set", value: max };
  if (/^\d$/.test(key)) {
    const digit = Number(key);
    return { kind: "set", value: digit === 0 ? null : Math.min(max, digit) };
  }
  return null;
}
