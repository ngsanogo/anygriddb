/**
 * The channels and heartbeats saved, each with what it watches, its
 * state and its last delivery: changed, switched, tested or removed
 * from its line, and its deliveries read in a window.
 */
import {
  Button,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Loading,
  SkeletonRows,
  TableScroll,
} from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { Fragment, useState } from "react";
import { toast } from "sonner";
import { useErrorText } from "../../lib/errors";
import { useWhen } from "../../lib/i18n";
import { trpc, useTRPC } from "../../lib/trpc";
import { LoadFailed } from "../shell/load-failed";
import {
  ActionsCell,
  ActionsHead,
  adminCell,
  AdminTable,
  AdminTableHead,
} from "./admin-list";
import {
  RemoveIntegrationDialog,
  useEventLabel,
  useProviderLabel,
  useSavedNotice,
  useSystemSchedules,
  useTestText,
} from "./notify-common";
import type {
  Integration,
  Provider,
  ScheduledAutomation,
} from "./notify-model";
import { sayAndReport } from "../../lib/act";

export function ChannelTable(props: {
  channels: readonly Integration[];
  providers: readonly Provider[];
  scheduled: readonly ScheduledAutomation[];
  onEdit: (row: Integration) => void;
  onRemoved: (id: string) => void;
}) {
  const { t } = useLingui();
  const when = useWhen();
  const api = useTRPC();
  const queryClient = useQueryClient();
  const errorText = useErrorText();
  const providerLabel = useProviderLabel();
  const statusLabel = useStatusLabel();
  const savedNotice = useSavedNotice();
  const testText = useTestText();
  const systemSchedules = useSystemSchedules();
  const [testing, setTesting] = useState<string | null>(null);
  /** What the last test answered, said under its own line. */
  const [tested, setTested] = useState<{ id: string; said: string } | null>(
    null,
  );
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);

  const scheduleLabel = (id: string): string =>
    systemSchedules.find((job) => job.id === id)?.label ??
    props.scheduled.find((item) => item.id === id)?.name ??
    id;

  function toggle(row: Integration) {
    void trpc.admin.notify.setEnabled
      .mutate({
        id: row.id,
        enabled: !row.enabled || row.status === "error",
      })
      .then(async (saved) => {
        const notice = savedNotice(saved.restartRequired);
        if (notice) toast.message(notice);
        await queryClient.invalidateQueries({
          queryKey: api.admin.notify.list.queryKey(),
        });
        await queryClient.invalidateQueries({
          queryKey: api.admin.notify.failing.queryKey(),
        });
      })
      .catch((error: unknown) => sayAndReport(error, errorText));
  }

  function sendTest(id: string) {
    setTesting(id);
    setTested(null);
    void trpc.admin.notify.test
      .mutate({ id })
      .then(async (result) => {
        setTested({ id, said: testText(result) });
        await queryClient.invalidateQueries({
          queryKey: api.admin.notify.list.queryKey(),
        });
      })
      .catch((error: unknown) => setTested({ id, said: errorText(error) }))
      .finally(() => setTesting(null));
  }

  return (
    <>
      {props.channels.length === 0 ? (
        <p className="rounded-sm border border-dashed border-border px-3 py-6 text-sm text-muted-foreground">
          {t`No integration yet. Add one above and send a test.`}
        </p>
      ) : (
        <AdminTable label={t`Channels and heartbeats`}>
          <AdminTableHead>
            <tr>
              <th className={adminCell("font-medium")}>{t`Name`}</th>
              <th className={adminCell("font-medium")}>{t`State`}</th>
              <th className={adminCell("font-medium")}>{t`Last delivery`}</th>
              <th className={adminCell("font-medium")}>{t`Watches`}</th>
              <ActionsHead />
            </tr>
          </AdminTableHead>
          <tbody>
            {props.channels.map((row) => {
              const kind = props.providers.find(
                (item) => item.id === row.provider,
              );
              const watches =
                kind?.family === "heartbeat"
                  ? row.schedules.length === 0
                    ? t`No schedule`
                    : row.schedules.map(scheduleLabel).join(", ")
                  : row.events.length === 0
                    ? t`No event`
                    : t`${row.events.length} events`;
              return (
                <Fragment key={row.id}>
                  <tr className="border-t border-border">
                    <td className={adminCell()}>
                      {row.name}
                      <span className="block text-xs text-muted-foreground">
                        {providerLabel(
                          row.provider,
                          kind?.label ?? row.provider,
                        )}
                      </span>
                    </td>
                    <td
                      className={adminCell(
                        row.status === "error" && "text-danger",
                      )}
                    >
                      {statusLabel(row.status)}
                      {row.lastError ? (
                        <span className="block text-xs text-muted-foreground">
                          {errorText(row.lastError)}
                        </span>
                      ) : null}
                    </td>
                    <td className={adminCell("whitespace-nowrap")}>
                      {row.lastDeliveryAt
                        ? when.instant(row.lastDeliveryAt)
                        : t`Never`}
                    </td>
                    <td
                      className={adminCell("max-w-56 truncate")}
                      title={watches}
                    >
                      {watches}
                    </td>
                    <ActionsCell>
                      <div className="flex items-center justify-end gap-1">
                        {/* On a phone the menu, which holds it too, is alone. */}
                        <Button
                          size="xs"
                          variant="ghost"
                          className="whitespace-nowrap max-md:hidden"
                          disabled={testing === row.id}
                          onClick={() => sendTest(row.id)}
                        >
                          {t`Send a test`}
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            aria-label={t`Actions for ${{ name: row.name }}`}
                            className="rounded p-1 hover:bg-muted"
                          >
                            <MoreHorizontal className="h-4 w-4" aria-hidden />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem
                              disabled={testing === row.id}
                              onSelect={() => sendTest(row.id)}
                            >
                              {t`Send a test`}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => setHistoryOf(row.id)}
                            >
                              {t`Delivery log`}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => props.onEdit(row)}
                            >
                              {t`Edit`}
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => toggle(row)}>
                              {row.status === "error"
                                ? t`Resume`
                                : row.enabled
                                  ? t`Disable`
                                  : t`Enable`}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-danger"
                              onSelect={() => setRemoveId(row.id)}
                            >
                              {t`Remove`}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </ActionsCell>
                  </tr>
                  {tested?.id === row.id ? (
                    <tr>
                      <td colSpan={5} className={adminCell("pb-2")}>
                        {/* As wide as the page shows, not as the table is. */}
                        <p
                          role="status"
                          className="sticky left-3 max-w-[min(36rem,70vw)] text-xs wrap-anywhere whitespace-pre-wrap text-muted-foreground"
                        >
                          {tested.said}
                        </p>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </AdminTable>
      )}
      {historyOf ? (
        <DeliveriesDialog
          id={historyOf}
          scheduleLabel={scheduleLabel}
          onClose={() => setHistoryOf(null)}
        />
      ) : null}
      <RemoveIntegrationDialog
        id={removeId}
        onClose={() => setRemoveId(null)}
        onRemoved={(restartRequired) => {
          const notice = savedNotice(restartRequired);
          if (notice) toast.message(notice);
          if (removeId === null) return;
          props.onRemoved(removeId);
        }}
      />
    </>
  );
}

function useStatusLabel() {
  const { t } = useLingui();
  return (status: Integration["status"]): string => {
    if (status === "error") return t`Failing`;
    if (status === "disabled")
      return t({ message: "Off", context: "a channel" });
    return t`On`;
  };
}

function useDeliveryState() {
  const { t } = useLingui();
  return (row: {
    status: "pending" | "success" | "failed";
    responseStatus: number | null;
  }): string => {
    if (row.status === "pending") return t`Waiting to be sent`;
    if (row.status === "failed") return t`Failed`;
    return row.responseStatus === null
      ? t`Sent`
      : t`Sent (${{ status: row.responseStatus }})`;
  };
}

/** A channel's deliveries, read again while the window is open. */
function DeliveriesDialog(props: {
  id: string;
  scheduleLabel: (id: string) => string;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const when = useWhen();
  const api = useTRPC();
  const errorText = useErrorText();
  const eventLabel = useEventLabel();
  const stateLabel = useDeliveryState();
  const history = useQuery({
    ...api.admin.notify.deliveries.queryOptions({ id: props.id }),
    refetchInterval: 5_000,
  });
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent title={t`Delivery log`} wide>
        {history.isLoading ? (
          <Loading>
            <SkeletonRows />
          </Loading>
        ) : null}
        {history.isError && !history.data ? (
          <LoadFailed error={history.error} part />
        ) : null}
        {history.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t`No delivery yet.`}</p>
        ) : null}
        {history.data?.length ? (
          <TableScroll label={t`Delivery log`} both className="max-h-[56vh]">
            <table className="w-full text-xs">
              <AdminTableHead>
                <tr>
                  <th className={adminCell()}>{t`When`}</th>
                  <th className={adminCell()}>{t`Event`}</th>
                  <th className={adminCell()}>{t`State`}</th>
                  <th className={adminCell()}>{t`Attempts`}</th>
                  <th className={adminCell()}>{t`Error`}</th>
                </tr>
              </AdminTableHead>
              <tbody>
                {history.data.map((row) => (
                  <tr key={row.id} className="border-t border-border">
                    <td className={adminCell("whitespace-nowrap")}>
                      {when.instant(row.createdAt)}
                    </td>
                    <td className={adminCell()}>
                      {row.event.startsWith("heartbeat.")
                        ? `${props.scheduleLabel(row.subject)} · ${eventLabel(row.event)}`
                        : eventLabel(row.event)}
                    </td>
                    <td className={adminCell()}>{stateLabel(row)}</td>
                    <td className={adminCell("tabular-nums")}>
                      {row.attempts}
                    </td>
                    <td className={adminCell()}>
                      {row.error ? errorText(row.error) : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
