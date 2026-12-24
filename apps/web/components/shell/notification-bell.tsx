import {
  Button,
  cn,
  Popover,
  PopoverContent,
  PopoverTrigger,
  textLink,
} from "@tableurdb/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { useErrorText } from "../../lib/errors";
import { useChannel } from "../../lib/realtime";
import { mayRead, useSession } from "../../lib/session";
import { trpc, useTRPC } from "../../lib/trpc";
import { useLingui } from "@lingui/react/macro";
import {
  NOTIFICATION_ICONS,
  useDescribeNotification,
  useOpenNotification,
  type NotificationItem,
} from "./notification-items";
import { useWhen } from "../../lib/i18n";
import { LoadFailed } from "./load-failed";
import { sayAndReport } from "../../lib/act";

const OPEN_EVENT = "tdb:notifications";

/** Opens the notification list, from the home page's count of the rest. */
export function openNotifications() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** Unread count, list, and live updates on the user's own channel. */
export function NotificationBell() {
  const { t } = useLingui();
  const errorText = useErrorText();
  const when = useWhen();
  const api = useTRPC();
  const queryClient = useQueryClient();
  const session = useSession();
  const describe = useDescribeNotification();
  const openNotification = useOpenNotification();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);
  const options = api.notifications.list.queryOptions({ limit: 30 });
  const list = useQuery({ ...options, enabled: mayRead(session.data) });
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: api.notifications.list.queryKey(),
    });
  useChannel(session.data?.id, {
    message: (message) => {
      if (message.type === "notification") void refresh();
    },
    resync: () => {
      void refresh();
    },
  });
  // Until the first read, the badge stays off: a missing count is not zero.
  const unread = list.data?.unread;
  const shown =
    unread !== undefined && unread > 99 ? "99+" : String(unread ?? "");
  const items = list.data?.notifications ?? [];

  function openItem(item: NotificationItem) {
    setOpen(false);
    openNotification(item);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="relative shrink-0"
          // The name says the count the badge shows, as a word of its own
          // (WCAG 2.5.3, label in name): "(1" is not "1" to a reader.
          aria-label={
            unread !== undefined && unread > 0
              ? t`Notifications, ${{ count: shown }} unread`
              : t`Notifications`
          }
        >
          <Bell className="h-4 w-4" aria-hidden />
          {unread !== undefined && unread > 0 ? (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-primary px-1 text-micro leading-4 font-semibold text-primary-foreground">
              {shown}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <span className="text-sm font-semibold">{t`Notifications`}</span>
          {unread !== undefined && unread > 0 ? (
            <button
              type="button"
              className={textLink("text-xs")}
              onClick={async () => {
                try {
                  await trpc.notifications.markRead.mutate({});
                  void refresh();
                } catch (cause) {
                  sayAndReport(cause, errorText);
                }
              }}
            >
              {t`Mark all as read`}
            </button>
          ) : null}
        </div>
        <ul className="max-h-96 overflow-y-auto">
          {items.map((item) => {
            const Icon = NOTIFICATION_ICONS[item.kind];
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => openItem(item)}
                  className={cn(
                    "flex w-full gap-2 px-3 py-2 text-left text-sm hover:bg-muted",
                    !item.read && "bg-accent/40",
                  )}
                >
                  <Icon
                    className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block">{describe(item)}</span>
                    <span className="text-xs text-muted-foreground">
                      {when.instant(item.createdAt)}
                    </span>
                  </span>
                  {!item.read ? (
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
                      aria-label={t`Unread`}
                    />
                  ) : null}
                </button>
              </li>
            );
          })}
          {list.isLoading ? (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              {t`Loading`}
            </li>
          ) : null}
          {list.isError && !list.data ? (
            <li className="px-3 py-4">
              <LoadFailed error={list.error} part />
            </li>
          ) : list.data && items.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              {t`No notifications`}
            </li>
          ) : null}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
