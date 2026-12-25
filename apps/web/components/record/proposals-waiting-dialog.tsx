import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  Loading,
  SkeletonRows,
} from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useWhen } from "../../lib/i18n";
import { useTRPC } from "../../lib/trpc";
import { LoadFailed } from "../shell/load-failed";
import { useTable } from "../table/table-context";

/**
 * The changes proposed to a table's rows that wait for an answer (ADR
 * 0238), the one waiting longest first. Each opens its row on its
 * proposals, where it is answered: nothing is answered from the list.
 */
export function ProposalsWaitingDialog(props: {
  onClose: () => void;
  onOpenRow: (rowId: string) => void;
}) {
  const { t } = useLingui();
  const when = useWhen();
  const api = useTRPC();
  const { table } = useTable();
  const waiting = useQuery(
    api.rows.proposalsWaiting.queryOptions({ tableId: table.id }),
  );
  const labels = new Map(
    table.columns.map((column) => [column.name, column.label]),
  );
  const listed = waiting.data?.proposals ?? [];
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent
        title={t`Proposed changes`}
        description={t`The changes proposed to this table's rows that wait for an answer, the oldest first. Open a row to answer.`}
      >
        {waiting.isLoading ? (
          <Loading>
            <SkeletonRows />
          </Loading>
        ) : null}
        {waiting.error ? <LoadFailed error={waiting.error} part /> : null}
        <ul className="flex max-h-80 flex-col divide-y divide-border overflow-y-auto">
          {listed.map((proposal) => {
            const name = proposal.proposedByName;
            const fields = proposal.fields
              .map((field) => labels.get(field) ?? field)
              .join(", ");
            return (
              <li key={proposal.id}>
                <button
                  type="button"
                  className="flex w-full flex-col gap-0.5 rounded-md px-1 py-1.5 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                  onClick={() => props.onOpenRow(proposal.rowId)}
                >
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {proposal.label}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {when.instant(proposal.createdAt)}
                    </span>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {t`${name} proposes: ${fields}`}
                  </span>
                </button>
              </li>
            );
          })}
          {waiting.data && listed.length === 0 ? (
            <li className="py-4 text-sm text-muted-foreground">
              {t`No proposed change waits for an answer.`}
            </li>
          ) : null}
        </ul>
        {waiting.data?.more ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {t`Others wait after these: they show once these are answered.`}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={props.onClose}>
            {t`Close`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
