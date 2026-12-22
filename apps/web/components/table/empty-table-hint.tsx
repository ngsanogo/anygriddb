import { Button } from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { Upload } from "lucide-react";
import type { EmptyStartPlace, emptyTableHint } from "./empty-table-hint-model";

/** What an empty view says (`emptyTableHint`). */
export function EmptyTableHint({
  hint,
  canImport,
  onImport,
  hasSearch,
  hasFilters,
  onClearSearch,
  onClearFilters,
  startPlace,
}: {
  hint: ReturnType<typeof emptyTableHint>;
  canImport: boolean;
  onImport: () => void;
  /** A search string emptied the view. */
  hasSearch?: boolean;
  /** Active filters emptied the view. */
  hasFilters?: boolean;
  onClearSearch?: () => void;
  onClearFilters?: () => void;
  /** Where a first row is added, when the view has none. */
  startPlace?: EmptyStartPlace;
}) {
  const { t } = useLingui();
  const place = startPlace ?? "line-above";
  if (hint === "nothing-matches") {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">
          {t`No row matches this view's filters or search.`}
        </p>
        {hasFilters || hasSearch ? (
          <div className="flex flex-wrap gap-2">
            {hasFilters && onClearFilters ? (
              <Button size="sm" variant="outline" onClick={onClearFilters}>
                {t`Clear filters`}
              </Button>
            ) : null}
            {hasSearch && onClearSearch ? (
              <Button size="sm" variant="outline" onClick={onClearSearch}>
                {t`Clear search`}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }
  if (hint === "empty") {
    return <p className="text-sm font-medium">{t`No rows yet.`}</p>;
  }
  if (hint !== "start") return null;
  // The view's own control adds a row: the hint points to it rather
  // than offering a second button that does the same.
  const start =
    place === "add-card"
      ? canImport
        ? t`Add a first card, or bring the rows of a CSV, Excel, or JSON file.`
        : t`Add a first card.`
      : place === "add-row"
        ? canImport
          ? t`Add a first row, or bring the rows of a CSV, Excel, or JSON file.`
          : t`Add a first row.`
        : canImport
          ? t`Add a first row on the line above, or bring the rows of a CSV, Excel, or JSON file.`
          : t`Add a first row on the line above.`;
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm font-medium">{t`No rows yet.`}</p>
      <p className="text-sm text-muted-foreground">{start}</p>
      {canImport ? (
        <Button size="sm" variant="outline" onClick={onImport}>
          <Upload className="h-4 w-4" aria-hidden />
          {t`Import a file`}
        </Button>
      ) : null}
    </div>
  );
}
