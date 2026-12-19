import type { KeyPress } from "./grid-keys";

/**
 * What is typed while a row just added is on its way: the keys have no cell
 * yet, and the cell they were left on is another row's. Gives the text once
 * this key is counted, or nothing for a key the grid answers as it would.
 * Enter waits with the text: on the cell left behind it would open that
 * cell, and what was typed would be lost. So does any key that moves, once
 * something is typed; Escape gives the text up.
 */
export function typedAhead(text: string, press: KeyPress): string | undefined {
  if (press.ctrlKey || press.metaKey || press.altKey) return undefined;
  if (press.key === "Backspace") return Array.from(text).slice(0, -1).join("");
  if (Array.from(press.key).length === 1) return text + press.key;
  if (press.key === "Enter") return text;
  return text !== "" && press.key !== "Escape" ? text : undefined;
}
