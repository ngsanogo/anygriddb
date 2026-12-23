/** What a key press holds, as the window hears it last. */
type HeardKey = Pick<
  KeyboardEvent,
  "key" | "ctrlKey" | "metaKey" | "defaultPrevented"
>;

/**
 * Whether a key asks for the keyboard help: Ctrl / (or ⌘ /) from anywhere,
 * and ? where nobody is typing. A key something on the page took already is
 * its own: on a cell, ? is the first letter of what is typed there.
 */
export function asksForHelp(event: HeardKey, typing: boolean): boolean {
  if (event.defaultPrevented) return false;
  if (event.ctrlKey || event.metaKey) return event.key === "/";
  return event.key === "?" && !typing;
}
