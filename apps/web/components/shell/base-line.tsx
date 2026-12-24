import { Link } from "@tanstack/react-router";
import { Folder, Table2 } from "lucide-react";
import { groupedTables, tablesOnALine } from "../../lib/base-tables";
import { tableAddress } from "../../lib/table-address";
import type { CatalogBase } from "../../lib/types";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";

/**
 * One base as a page of reading lists it: its name, the role held, then
 * the tables it holds, each a link to the table. A page of a workspace
 * that only has the name looks the tables up in the catalog.
 */
export function BaseLine({
  base,
  role,
}: {
  base: Pick<CatalogBase, "id" | "name" | "description" | "folders" | "tables">;
  role?: string;
}) {
  const { t } = useLingui();
  const { groups, more } = tablesOnALine(
    groupedTables(base.folders, base.tables),
  );
  return (
    <li className="border-b border-rule py-3">
      <Link
        to="/b/$baseId"
        params={{ baseId: base.id }}
        className="flex min-h-8 items-baseline gap-3 hover:bg-muted"
      >
        <span className="min-w-0 truncate text-base font-semibold">
          {base.name}
        </span>
        {role ? (
          <span className="shrink-0 text-xs text-muted-foreground">{role}</span>
        ) : null}
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
          {base.tables.length === 0
            ? t`No tables yet`
            : plural(base.tables.length, {
                one: `# table`,
                other: `# tables`,
              })}
        </span>
      </Link>
      {base.description ? (
        <p className="mt-0.5 max-w-prose truncate text-sm text-muted-foreground">
          {base.description}
        </p>
      ) : null}
      {groups.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-2">
          {groups.map((group) => (
            <li key={group.folder?.id ?? "loose"}>
              {group.folder ? (
                <p className="mb-0.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Folder className="h-3 w-3 shrink-0" aria-hidden />
                  {group.folder.name}
                </p>
              ) : null}
              <ul className={group.folder ? "pl-4" : undefined}>
                {group.tables.map((table) => (
                  <li key={table.id}>
                    <Link
                      to="/b/$baseId/t/$tableId/{-$viewId}"
                      params={tableAddress(base.id, table.id)}
                      className="flex min-h-8 items-center gap-2 text-sm hover:bg-muted"
                    >
                      <Table2
                        className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                      <span className="min-w-0 truncate">{table.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : null}
      {more > 0 ? (
        <Link
          to="/b/$baseId"
          params={{ baseId: base.id }}
          className="mt-1 inline-flex min-h-8 items-center text-sm text-muted-foreground hover:underline"
        >
          {plural(more, {
            one: `# more table`,
            other: `# more tables`,
          })}
        </Link>
      ) : null}
    </li>
  );
}
