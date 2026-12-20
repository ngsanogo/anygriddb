import type { Locale } from "@anygriddb/core";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { createContext, use, type ReactNode } from "react";
import { useLocale } from "../../lib/i18n";
import { useCatalog } from "../../lib/session";
import { useTRPC } from "../../lib/trpc";
import type {
  CatalogColumn,
  CatalogTable,
  Collaborator,
  Grant,
} from "../../lib/types";
import { LoadFailed } from "../shell/load-failed";
import { EmptyState, NotebookPage } from "../shell/notebook-page";
import { NotShared } from "../shell/not-shared";
import { fieldTakesChanges } from "./cell-lets";
import { tableRights } from "./table-rights";

/** What a page of a table that is not one of its views reads of it. */
export type TableFrame = {
  baseId: string;
  table: CatalogTable;
  tables: readonly CatalogTable[];
  columns: readonly CatalogColumn[];
  people: ReadonlyMap<string, Collaborator>;
  locale: Locale;
  role: Grant | null;
  rights: TableRights;
};

const TableFrameContext = createContext<TableFrame | null>(null);

export function useTableFrame(): TableFrame {
  const frame = use(TableFrameContext);
  if (!frame) throw new Error("Table frame missing");
  return frame;
}

type TableRights = ReturnType<typeof tableRights>;

/**
 * A page of a table's own beside its views (its automations, its status
 * circuit, an import into it), at an address under the table's: its
 * title, a link back to the table, and what it holds only for a reader
 * who may use it. Drawn inside `InBase`, which read the catalog.
 */
export function TablePage(props: {
  baseId: string;
  tableId: string;
  title: string;
  description?: ReactNode;
  width?: "page" | "wide";
  /** Whether the reader may use the page, from what they may do here. */
  may: (rights: TableRights) => boolean;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const { locale } = useLocale();
  const api = useTRPC();
  const catalog = useCatalog();
  const collaborators = useQuery(
    api.catalog.collaborators.queryOptions({ baseId: props.baseId }),
  );
  const base = catalog.data?.find((item) => item.id === props.baseId);
  const table = base?.tables.find((item) => item.id === props.tableId);
  if (!base || !table) {
    return <NotShared table baseId={base ? props.baseId : undefined} />;
  }
  const role = table.role ?? base.role ?? null;
  const rights = tableRights({
    role,
    external: table.external,
    takesChanges: table.columns.some(fieldTakesChanges),
    sorted: false,
  });
  const back = (
    <Link
      to="/b/$baseId/t/$tableId/{-$viewId}"
      params={{ baseId: props.baseId, tableId: props.tableId }}
      className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {table.name}
    </Link>
  );
  const frame: TableFrame = {
    baseId: props.baseId,
    table,
    tables: base.tables,
    columns: table.columns,
    people: new Map(
      (collaborators.data?.users ?? []).map((person) => [person.id, person]),
    ),
    locale,
    role,
    rights,
  };
  return (
    <div className="flex-1 overflow-y-auto">
      <NotebookPage
        title={props.title}
        description={props.description}
        back={back}
        width={props.width}
      >
        {props.may(rights) ? (
          <TableFrameContext value={frame}>
            {collaborators.isError && !collaborators.data ? (
              <LoadFailed error={collaborators.error} part />
            ) : null}
            {props.children}
          </TableFrameContext>
        ) : (
          <EmptyState
            title={t`This page is not open to you.`}
            description={t`Your role on this table does not let you use it. Its owner or an administrator can change that.`}
          />
        )}
      </NotebookPage>
    </div>
  );
}
