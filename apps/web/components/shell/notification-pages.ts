import type { InfiniteData } from "@tanstack/react-query";
import type { RouterOutputs } from "../../lib/trpc";

type NotificationPage = RouterOutputs["notifications"]["list"];
type NotificationPages = InfiniteData<NotificationPage, string | null>;

/** The bell's list back on its latest page, whatever was read past it. */
export function latestPage(
  held: NotificationPages | undefined,
): NotificationPages | undefined {
  return (
    held && {
      pages: held.pages.slice(0, 1),
      pageParams: held.pageParams.slice(0, 1),
    }
  );
}

/**
 * The first notification of each page asked for with "Show earlier": it
 * takes the keyboard when it is drawn, the button being now under the page,
 * or gone.
 */
export function firstOfEarlier(
  pages: readonly Pick<NotificationPage, "notifications">[],
): ReadonlySet<string> {
  return new Set(
    pages.slice(1).flatMap((page) => page.notifications[0]?.id ?? []),
  );
}
