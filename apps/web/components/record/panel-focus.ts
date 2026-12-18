import { useEffect, useRef, type RefObject } from "react";

/** Where the keyboard is, as the row's panel sees it. */
export type KeyboardPlace = "panel" | "menu" | "page" | "nowhere";

/**
 * How long a row opened from a menu's entry waits for the menu to give the
 * keyboard back before taking it anyway.
 */
const MENU_GIVES_BACK_MS = 500;

/**
 * A row that opens takes the keyboard into its panel, unless the keyboard
 * is there already: the panel's own buttons walk from row to row.
 */
export function takesKeyboard(place: KeyboardPlace): boolean {
  return place !== "panel";
}

/**
 * A row opened from a menu's entry (a cell's "Expand row") waits for the
 * menu to give the keyboard back to where it was opened, and takes it from
 * there: the entry goes with its menu, and a panel that came back to it
 * on closing left the keyboard nowhere.
 */
export function waitsForMenu(place: KeyboardPlace): boolean {
  return place === "menu";
}

/**
 * A panel that closes gives the keyboard back to what opened it, when
 * closing left it nowhere and that element is still drawn. A person who
 * moved on to something else on the page keeps their place.
 */
export function givesKeyboardBack(
  place: KeyboardPlace,
  openerDrawn: boolean,
): boolean {
  return place === "nowhere" && openerDrawn;
}

function placeOf(panel: HTMLElement | null): KeyboardPlace {
  const active = document.activeElement;
  if (!active || active === document.body) return "nowhere";
  if (panel?.contains(active)) return "panel";
  return active.closest('[role="menu"]') ? "menu" : "page";
}

/**
 * The row's panel, beside the page, as the keyboard meets it: it takes
 * the keyboard when a row opens in it, and gives it back to what opened
 * it (a card, a day, the grid) when it closes. Without this a card opened
 * from the keyboard left its row beyond every other card of the view.
 * Off where the panel covers the page: a dialog does this itself.
 */
export function usePanelFocus(
  rowId: string | undefined,
  beside: boolean,
): RefObject<HTMLElement | null> {
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const element = panel.current;
    if (!beside || !element || rowId === undefined) return;
    const place = placeOf(element);
    if (!takesKeyboard(place)) return;
    const take = () => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body) {
        opener.current = active;
      }
      element.focus();
    };
    if (!waitsForMenu(place)) {
      take();
      return;
    }
    // Given back to the panel itself (its own menu), the keyboard stays.
    const waiting = new AbortController();
    const settle = () => {
      waiting.abort();
      if (takesKeyboard(placeOf(element))) take();
    };
    const late = setTimeout(settle, MENU_GIVES_BACK_MS);
    waiting.signal.addEventListener("abort", () => clearTimeout(late));
    document.addEventListener(
      "focusin",
      () => {
        if (placeOf(element) !== "menu") settle();
      },
      { signal: waiting.signal },
    );
    return () => waiting.abort();
  }, [rowId, beside]);
  useEffect(
    () => () => {
      const from = opener.current;
      if (from && givesKeyboardBack(placeOf(null), from.isConnected)) {
        from.focus();
      }
    },
    [],
  );
  return panel;
}
