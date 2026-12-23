import { Loading, Skeleton, SkeletonRows } from "@tableurdb/ui";
import type { ReactNode } from "react";
import { useCatalog } from "../../lib/session";
import { LoadFailed } from "./load-failed";
import { NotShared } from "./not-shared";

/**
 * A page of a base, drawn once the reader's catalog holds that base. One
 * that does not exist, or is not shared with them, is said so on every
 * page it has, and nothing is asked of the server about it: a page that
 * asked first was refused, and stayed blank or offered to try again.
 */
export function InBase({
  baseId,
  children,
}: {
  baseId: string;
  children: ReactNode;
}) {
  const catalog = useCatalog();
  if (!catalog.data) {
    if (catalog.isError) {
      return <LoadFailed error={catalog.error} />;
    }
    return (
      <Loading className="flex flex-1 flex-col gap-3 overflow-hidden p-3">
        <Skeleton className="h-6 w-48" />
        <SkeletonRows rows={12} columns={6} />
      </Loading>
    );
  }
  if (!catalog.data.some((base) => base.id === baseId)) {
    return <NotShared />;
  }
  return children;
}
