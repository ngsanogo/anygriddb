import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

/** What a person searched a table for. */
type Searched = { text: string; by: string };

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** The table's search, on this step of the browser's history. */
    searched?: Searched;
  }
}

/** A step of the history, as far as a table's search is asked of it. */
type Step = { pathname: string; state: { searched?: Searched | undefined } };

/**
 * The search this step holds, for the person who made it alone; null when
 * the step is another page's. The table is still drawn for a moment once
 * one has left it, and its search is not the next page's.
 */
export function searchOf(
  { pathname, state }: Step,
  table: string,
  person: string | undefined,
): string | null {
  if (pathname !== table && !pathname.startsWith(`${table}/`)) return null;
  const { searched } = state;
  return searched && searched.by === person ? searched.text : "";
}

/**
 * A table's search, found again when one comes back to the table, or once
 * the page is drawn again, as the browser finds what was typed in a page of
 * its own. It is kept with the step of the history, which no one else sees:
 * a search may hold someone's name, and an address is copied, sent, and
 * written in a server's log.
 */
export function useKeptSearch(
  /** The table's own address, whatever its view: `/b/…/t/…`. */
  table: string,
  person: string | undefined,
): [string, (text: string) => void] {
  const navigate = useNavigate();
  const held = useLocation({
    select: (location) => searchOf(location, table, person),
  });
  const [search, setSearch] = useState(held ?? "");
  // Every step of the table says what is searched: the one the search was
  // typed on, and those it goes to from there, a view beside or a row opened.
  useEffect(() => {
    if (person === undefined || held === null || held === search) return;
    void navigate({
      to: ".",
      search: true,
      hash: true,
      state: ({ searched: _before, ...step }) =>
        search === ""
          ? step
          : { ...step, searched: { text: search, by: person } },
      replace: true,
    });
  }, [held, navigate, person, search]);
  return [search, setSearch];
}
