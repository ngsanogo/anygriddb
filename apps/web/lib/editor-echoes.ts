/**
 * What a code editor sent up to its page and the page has not yet given
 * back. The page draws again a moment after each change, and a draw can
 * carry a text the editor sent before its last one: writing that text
 * into the editor would undo what was typed since, a letter lost while
 * typing fast. Only a text the page set itself (a reset, another action
 * chosen) replaces what the editor holds.
 */
export function editorEchoes(): {
  /** The editor sent `text` up to the page. */
  sent: (text: string) => void;
  /**
   * What the editor writes once the page gives `value` while it holds
   * `text`: `value` when the page set it, `undefined` when it is the
   * editor's own, now or as it was a moment ago.
   */
  fromPage: (value: string, text: string) => string | undefined;
} {
  const pending: string[] = [];
  return {
    sent(text) {
      pending.push(text);
    },
    fromPage(value, text) {
      if (value === text) {
        pending.length = 0;
        return undefined;
      }
      const at = pending.indexOf(value);
      if (at !== -1) {
        // The page draws what it was sent in order: those before are past.
        pending.splice(0, at + 1);
        return undefined;
      }
      pending.length = 0;
      return value;
    },
  };
}
