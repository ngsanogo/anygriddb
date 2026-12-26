/** A schedule's time with another minute: an hourly run keeps no other part of it. */
export function atMinute(at: string, minute: number): string {
  const kept = Math.min(59, Math.max(0, Math.trunc(minute) || 0));
  return `${at.slice(0, 3)}${String(kept).padStart(2, "0")}`;
}
