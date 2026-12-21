import { useEffect } from "react";

/**
 * What the browser's tab says: the page, from the most precise to the
 * widest, then the instance's name (ADR 0072). A tab, a bookmark and the
 * history then tell one page from another, and a screen reader says where
 * a link led.
 */
export function tabTitle(
  page: readonly (string | undefined)[],
  instance: string,
): string {
  return [...page, instance]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(" · ");
}

/** The pages that named the tab, the last drawn on top, and the name. */
const tab: { instance: string; pages: { parts: readonly string[] }[] } = {
  instance: "",
  pages: [],
};

function write() {
  document.title = tabTitle(tab.pages.at(-1)?.parts ?? [], tab.instance);
}

/** The instance's name, at the end of every tab's title. */
export function useInstanceTab(name: string): void {
  useEffect(() => {
    tab.instance = name;
    write();
  }, [name]);
}

/**
 * Names the tab after the page while it is drawn; the page under it, or
 * the instance alone, gets it back when it goes.
 */
export function usePageTab(...parts: (string | undefined)[]): void {
  const named = JSON.stringify(parts.filter((part) => part?.trim()));
  useEffect(() => {
    const entry = { parts: JSON.parse(named) as string[] };
    if (entry.parts.length === 0) return;
    tab.pages.push(entry);
    write();
    return () => {
      tab.pages.splice(tab.pages.indexOf(entry), 1);
      write();
    };
  }, [named]);
}
