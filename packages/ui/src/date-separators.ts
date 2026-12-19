/**
 * What ends a part of a date as it is typed: `5/1/2027 14:30`, `5.1.2027`,
 * `5-1-2027`.
 */
const SEPARATOR = /^[/.:\-\s]$/;

/** What a character typed in a part of the field does. */
export type DateKey =
  /** Goes to the next part: the one it was typed in is written. */
  | "next"
  /** Nothing: the field went to the next part by itself, or there is none. */
  | "drop"
  /** The field's own to take. */
  | "take";

/**
 * A part short of its two digits waits for the second: without this, the
 * `1` of `5/1/2027` took the year's first digit and was December. A part
 * already full has passed the keyboard on, and its separator comes late.
 */
export function dateKey(typed: string, writtenHere: boolean): DateKey {
  if (!SEPARATOR.test(typed)) return "take";
  return writtenHere ? "next" : "drop";
}

/** The parts of the field one can type in, in their order. */
function partsOf(field: HTMLElement): HTMLElement[] {
  return [
    ...field.querySelectorAll<HTMLElement>(
      '[data-type]:not([data-type="literal"])',
    ),
  ].filter((part) => part.isContentEditable);
}

/**
 * Takes the separators typed in a date field, as a ref of the element that
 * holds its parts. It listens before the parts do: they move the keyboard
 * on as they take a digit.
 */
export function readSeparators(field: HTMLElement | null) {
  if (!field) return undefined;
  /** The part that took a character since the keyboard reached it. */
  let written: EventTarget | null = null;
  const onInput = (event: InputEvent) => {
    const part = event.target;
    if (event.data === null) return;
    const key = dateKey(event.data, part === written);
    if (key === "take") {
      written = part;
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (key === "drop") return;
    written = null;
    const parts = partsOf(field);
    parts[parts.findIndex((item) => item === part) + 1]?.focus();
  };
  const onFocus = () => {
    written = null;
  };
  field.addEventListener("beforeinput", onInput, { capture: true });
  field.addEventListener("focusin", onFocus);
  return () => {
    field.removeEventListener("beforeinput", onInput, { capture: true });
    field.removeEventListener("focusin", onFocus);
  };
}
