/** How long an entry's action waits for its menu before it goes on anyway. */
const MENU_GIVES_BACK_MS = 500;

/**
 * Runs `act` once the menu whose entry was chosen has given the keyboard
 * back to where it was opened, at once where no menu holds it. The page
 * under an open menu is inert: what takes the keyboard before is undone by
 * the menu as it closes. Returns what gives the wait up.
 */
export function onceMenuGivesBack(act: () => void): () => void {
  const inMenu = () =>
    Boolean(document.activeElement?.closest('[role="menu"]'));
  if (!inMenu()) {
    act();
    return () => undefined;
  }
  const waiting = new AbortController();
  const settle = () => {
    waiting.abort();
    act();
  };
  const late = setTimeout(settle, MENU_GIVES_BACK_MS);
  waiting.signal.addEventListener("abort", () => clearTimeout(late));
  document.addEventListener(
    "focusin",
    () => {
      if (!inMenu()) settle();
    },
    { signal: waiting.signal },
  );
  return () => waiting.abort();
}
