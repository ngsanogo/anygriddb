import { rowFormat } from "@anygriddb/core";
import { cn, Input } from "@anygriddb/ui";
import { useLingui } from "@lingui/react/macro";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n";
import type { CatalogColumn, Collaborator } from "../../lib/types";
import { CellValueView } from "../fields/cell-value";
import { formatClass } from "../table/cell-format";
import { drawnFields } from "../views/card-fields";

/**
 * What the pages of a public link share, whatever they draw its rows as:
 * a list, cards, a calendar.
 */

/** A link names no one: whoever opens it is told of no account. */
export const NO_PEOPLE: ReadonlyMap<string, Collaborator> = new Map();

/** Where the visitor is: a moment's day is counted there. */
export const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** A row as a link gives it: the fields it shows, under their names. */
export type LinkRow = Readonly<Record<string, unknown>>;

/**
 * The field a link's row is named by: the one its view names, else the
 * table's primary field, else the first the link shows.
 */
export function titleFieldOf(
  columns: readonly CatalogColumn[],
  titleColumn: string | undefined,
): CatalogColumn | undefined {
  return (
    (titleColumn
      ? columns.find((column) => column.name === titleColumn)
      : undefined) ??
    columns.find((column) => column.isPrimary) ??
    columns[0]
  );
}

/**
 * What a visitor types to find rows, and the same text once they have
 * stopped typing: the rows are asked for then, not at each key.
 */
export function useSearch(): {
  typed: string;
  setTyped: (text: string) => void;
  asked: string;
} {
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setAsked(typed.trim()), 250);
    return () => clearTimeout(timer);
  }, [typed]);
  return { typed, setTyped, asked };
}

/** The field a visitor searches the link's rows with. */
export function SearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (text: string) => void;
}) {
  const { t } = useLingui();
  return (
    <div className="relative max-md:min-w-0 max-md:flex-1">
      <Search
        className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 opacity-50"
        aria-hidden
      />
      <Input
        aria-label={t`Search`}
        placeholder={t`Search`}
        className="h-8 w-56 pl-7 max-md:w-full"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

/**
 * What keeps a link's rows from being copied when its maker asked so: the
 * text is not selected, and a copy takes nothing.
 */
export function copyGuard(allowCopy: boolean) {
  return {
    className: allowCopy ? "" : "select-none",
    onCopy: (event: { preventDefault: () => void }) => {
      if (!allowCopy) event.preventDefault();
    },
  };
}

/** A row's fields, each under its name: those that hold something. */
export function RowFields({
  row,
  columns,
}: {
  row: LinkRow;
  columns: readonly CatalogColumn[];
}) {
  const { locale } = useLocale();
  return (
    <dl className="mt-2 flex flex-col gap-1">
      {drawnFields(row, columns).map(({ column, value, error }) => (
        <div key={column.name}>
          <dt className="text-micro text-muted-foreground">{column.label}</dt>
          <dd
            className={cn(
              "flex min-w-0 text-xs",
              formatClass(rowFormat(row, column.name)),
            )}
          >
            <CellValueView
              value={value}
              error={error}
              column={column}
              locale={locale}
              people={NO_PEOPLE}
              inColumn={false}
              unticked
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}
