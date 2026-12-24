import { useEffect, useMemo, useRef } from "react";

/** A store the page can do without: a private window may refuse it. */
export type SearchMemory = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

/** The browser's session store, or a store that forgets when it refuses. */
export function browserSession(): SearchMemory {
  return {
    getItem(key) {
      try {
        return sessionStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      sessionStorage.setItem(key, value);
    },
    removeItem(key) {
      sessionStorage.removeItem(key);
    },
  };
}

/** What the name of every remembered address starts with. */
const REMEMBERED = "tableurdb.admin.";

/** Forgets every address the tab remembers: the next person's start bare. */
export function forgetSearches(
  store: () => Storage = () => sessionStorage,
): void {
  try {
    const held = store();
    for (const key of Object.keys(held)) {
      if (key.startsWith(REMEMBERED)) held.removeItem(key);
    }
  } catch {
    // A store the browser refuses holds nothing.
  }
}

/**
 * Remembers a page's address for the tab. A value the schema drops is
 * dropped here too. An empty address clears the memory.
 */
export function rememberSearch<T extends object>(
  key: string,
  parse: (value: unknown) => T,
  memory: SearchMemory,
) {
  return {
    read(): T {
      try {
        const raw = memory.getItem(key);
        if (!raw) return parse({});
        return parse(JSON.parse(raw) as unknown);
      } catch {
        return parse({});
      }
    },
    write(value: T) {
      try {
        if (Object.keys(value).length === 0) memory.removeItem(key);
        else memory.setItem(key, JSON.stringify(value));
      } catch {
        // The address still holds the choice.
      }
    },
  };
}

/**
 * What an address does with the tab's memory. `synced` is the address
 * this page last settled on, null when it has just opened. An address
 * with parameters wins, and is remembered. A bare one on opening takes
 * the memory back, and asks the address to show it. A bare one after
 * parameters means the reader cleared the filters: the memory is
 * dropped, or it would put the old choice back.
 */
export function visitSearch<T extends object>(
  url: T,
  synced: string | null,
  read: () => T,
): { search: T; remember: T | null; navigate: T | null; synced: string } {
  if (Object.keys(url).length > 0) {
    return {
      search: url,
      remember: url,
      navigate: null,
      synced: JSON.stringify(url),
    };
  }
  if (synced === null) {
    const stored = read();
    if (Object.keys(stored).length > 0) {
      return {
        search: stored,
        remember: null,
        navigate: stored,
        synced: JSON.stringify(stored),
      };
    }
    return { search: url, remember: null, navigate: null, synced: "{}" };
  }
  return { search: url, remember: url, navigate: null, synced: "{}" };
}

/**
 * The filters a page shows. A link with parameters opens as written. A
 * bare address opens what this tab last chose. Clearing the filters
 * (navigating to a bare address after the page had parameters) drops
 * the memory: it must not put the old choice back.
 */
export function useRememberedSearch<T extends object>(
  key: string,
  parse: (value: unknown) => T,
  url: T,
  navigate: (next: T) => void,
): T {
  const store = useMemo(
    () => rememberSearch(key, parse, browserSession()),
    [key, parse],
  );
  const serial = JSON.stringify(url);
  /** Null until this mount has synced once; then the last address serial. */
  const sent = useRef<string | null>(null);
  useEffect(() => {
    const visit = visitSearch(url, sent.current, () => store.read());
    sent.current = visit.synced;
    if (visit.remember) store.write(visit.remember);
    if (visit.navigate) navigate(visit.navigate);
  }, [navigate, serial, store, url]);
  // Before the first sync, a bare address shows what the tab remembers.
  if (sent.current === null)
    return visitSearch(url, null, () => store.read()).search;
  return url;
}
