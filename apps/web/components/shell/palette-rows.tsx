import {
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
  useCommandMatches,
  useCommandSearch,
} from "@anygriddb/ui";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useTRPC } from "../../lib/trpc";

/** What the server asks of a search: fewer characters match too much. */
const SEARCH_CHARS = 2;

/** The pause after the last key before the rows are asked for. */
const TYPING_MS = 250;

type RowHit = {
  tableId: string;
  tableName: string;
  rowId: string;
  label: string;
};

type RowSearch =
  | { state: "idle" | "searching" | "failed" }
  | {
      state: "done";
      hits: RowHit[];
      more: boolean;
      searched: number;
      tables: number;
    };

/**
 * The rows of the open base that hold what is typed, asked of the server
 * a moment after typing stops. Only the answer to what is typed now is
 * given: one to an earlier text is not shown as this one's.
 */
function useRowSearch(baseId: string | undefined, typed: string): RowSearch {
  const api = useTRPC();
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setAsked(typed), TYPING_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  const wanted = baseId !== undefined && typed.length >= SEARCH_CHARS;
  const ready = wanted && asked === typed;
  const found = useQuery({
    ...api.rows.find.queryOptions({
      baseId: baseId ?? "",
      search: ready ? asked : "",
    }),
    enabled: ready,
  });
  if (!wanted) return { state: "idle" };
  if (!ready) return { state: "searching" };
  if (found.isError) return { state: "failed" };
  if (!found.data) return { state: "searching" };
  return { state: "done", ...found.data };
}

/**
 * The palette's options, the rows of the open base after them, and what
 * the search of rows says: in text beside the list, never as an option
 * that does nothing.
 */
export function PaletteResults(props: {
  /** The base on screen; without one, no row is searched. */
  baseId: string | undefined;
  go: (navigation: () => Promise<void>) => void;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const typed = useCommandSearch().trim();
  const matches = useCommandMatches();
  const rows = useRowSearch(props.baseId, typed);
  const hits = rows.state === "done" ? rows.hits : [];
  // What the search of rows says besides its rows, if anything.
  let note: string | undefined;
  if (rows.state === "failed") note = t`Rows could not be searched.`;
  else if (rows.state === "done" && rows.searched < rows.tables) {
    note =
      rows.searched === 0
        ? t`Rows could not be searched.`
        : t`Searched ${{ searched: rows.searched }} of the base's ${{ tables: rows.tables }} tables. Open a table to search the others.`;
  } else if (rows.state === "done" && rows.more) {
    note = t`More rows match. Open a table and search there.`;
  }
  const { baseId } = props;
  return (
    <>
      <CommandEmpty>
        <span className="block px-2 py-4 text-sm">
          {rows.state === "searching" ? (
            <span className="text-muted-foreground">{t`Searching rows…`}</span>
          ) : (
            <>
              <span className="font-medium text-foreground">
                {t`No results`}
              </span>
              <span className="mt-1 block text-muted-foreground">
                {note ??
                  (baseId
                    ? t`Try another name, or a word from a row of this base.`
                    : t`Try another table or base name, or open a recent one from home.`)}
              </span>
            </>
          )}
        </span>
      </CommandEmpty>
      <CommandList>
        {props.children}
        {baseId && hits.length > 0 ? (
          <CommandGroup heading={t`Rows`}>
            {hits.map((hit) => (
              <CommandItem
                key={`${hit.tableId}:${hit.rowId}`}
                value={`row ${hit.tableId} ${hit.rowId}`}
                found
                onSelect={() =>
                  props.go(() =>
                    navigate({
                      to: "/b/$baseId/t/$tableId/{-$viewId}",
                      params: { baseId, tableId: hit.tableId },
                      search: { row: hit.rowId },
                    }),
                  )
                }
              >
                <Search className="h-4 w-4 opacity-70" aria-hidden />
                <span className="truncate">{hit.label}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                  {hit.tableName}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
      {/* There before what it says, so that it is announced. With no option
          left, the empty list says it instead. */}
      {baseId ? (
        <p
          role="status"
          className="border-t border-border px-3 py-2 text-xs text-muted-foreground empty:border-0 empty:py-0"
        >
          {matches > 0
            ? rows.state === "searching"
              ? t`Searching rows…`
              : note
            : null}
        </p>
      ) : null}
    </>
  );
}
