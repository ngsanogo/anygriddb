/**
 * The press that follows a drag and drop, in a browser that sends no
 * `pointerdown` for it.
 *
 * Safari on a Mac holds the pointer for pressed once a drag has started:
 * the drop gives it no `pointerup`, so the next press of the mouse comes as
 * a `mousedown`, a `pointerup` and a `click`, without the `pointerdown`
 * that starts a press (https://bugs.webkit.org/show_bug.cgi?id=202287).
 * A control that follows the pointer's events then takes the first click
 * after a row, a card or a widget was moved for nothing at all.
 *
 * Here the missing event is sent in its place, to what the mouse pressed,
 * before its `mousedown`. A browser that sends its own never gets one more:
 * the first `pointerdown` after a drag says nothing is owed.
 */

/** What is owed of the press that follows a drag. */
export function pressAfterDrag() {
  let owed = false;
  return {
    /** A drag has ended, by a drop or without one. */
    dragEnded: () => {
      owed = true;
    },
    /** The browser sent the pointer's press itself. */
    pointerPressed: () => {
      owed = false;
    },
    /**
     * Whether this press of the mouse came without its pointer's. Only the
     * main button starts a press, and only the first press is ever owed.
     */
    mousePressed: (button: number): boolean => {
      const missed = owed && button === 0;
      owed = false;
      return missed;
    },
  };
}

/** The number that browser gives the mouse among the pointers. */
const MOUSE_POINTER = 1;

/**
 * Sends, in `page`, the `pointerdown` a press after a drag came without.
 * The drag's end and the pointer's events are read as they reach the
 * window; the mouse's press is read at the document, once the window's own
 * listeners have seen it as the browser sent it, and before any control.
 */
export function watchPressAfterDrag(page: Window): void {
  const press = pressAfterDrag();
  const inFirst = { capture: true };
  page.addEventListener("dragend", press.dragEnded, inFirst);
  page.addEventListener("drop", press.dragEnded, inFirst);
  page.addEventListener("pointerdown", press.pointerPressed, inFirst);
  page.document.addEventListener(
    "mousedown",
    (event) => {
      if (!press.mousePressed(event.button)) return;
      event.target?.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          composed: true,
          view: page,
          pointerId: MOUSE_POINTER,
          pointerType: "mouse",
          isPrimary: true,
          // A mouse with a button down, as the events of pointers have it.
          width: 1,
          height: 1,
          pressure: 0.5,
          button: 0,
          buttons: 1,
          clientX: event.clientX,
          clientY: event.clientY,
          screenX: event.screenX,
          screenY: event.screenY,
          ctrlKey: event.ctrlKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          metaKey: event.metaKey,
        }),
      );
    },
    inFirst,
  );
}
