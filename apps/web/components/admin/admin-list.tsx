import { Button, cn, Select, TableScroll } from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { type HTMLAttributes, type ReactNode, useEffect, useRef } from "react";
import { ADMIN_PAGE_SIZES, type AdminPageSize } from "./admin-page-size";
import { clearance } from "./table-clearance";

/**
 * What takes the keyboard in a table is scrolled clear of what stays while
 * it scrolls: the header row, and a column kept at the end (`data-stays`,
 * `ActionsHead`), by `clearance`. Tab brought a sort's button
 * under the actions, and Shift+Tab a row under the header. What lies in a
 * cell that stays is left where it is: it is always in view. Returns what
 * stops the watch.
 */
function keepClearOfWhatStays(box: HTMLDivElement): () => void {
  const clear = (target: Element) => {
    const cell = target.closest("th, td");
    if (cell && getComputedStyle(cell).position === "sticky") return;
    const { up, right } = clearance(
      target.getBoundingClientRect(),
      {
        head: box.querySelector("thead")?.getBoundingClientRect(),
        end: box.querySelector("[data-stays]")?.getBoundingClientRect(),
      },
      box.getBoundingClientRect(),
      target.closest("thead") !== null,
    );
    box.scrollTop -= up;
    box.scrollLeft += right;
  };
  // After the browser's own scroll, which brings the target to the edge.
  const onFocus = (event: FocusEvent) => {
    const { target } = event;
    if (target instanceof Element) requestAnimationFrame(() => clear(target));
  };
  box.addEventListener("focusin", onFocus);
  return () => box.removeEventListener("focusin", onFocus);
}

/**
 * Scroll shell for an Administration table (`TableScroll`): grows with a
 * few rows, caps at the viewport so long lists stay on the page, sticky
 * header inside, its hidden sides shaded.
 */
export function AdminTable({
  children,
  className,
  tableClassName,
  label,
  ...region
}: {
  children: ReactNode;
  className?: string;
  tableClassName?: string;
  /** Names the scrolling region, reached from the keyboard. */
  label: string;
} & Omit<HTMLAttributes<HTMLDivElement>, "aria-label">) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      scroller.current ? keepClearOfWhatStays(scroller.current) : undefined,
    [],
  );
  return (
    <TableScroll
      {...region}
      ref={scroller}
      label={label}
      both
      className={cn(
        "max-h-[calc(100dvh-14rem)] rounded-sm border border-border",
        className,
      )}
    >
      <table className={cn("w-full text-sm", tableClassName)}>{children}</table>
    </TableScroll>
  );
}

/**
 * A cell of an Administration table, a header's included: one room for
 * every list, so a header stands over its column and a page of tokens is
 * as dense as a page of accounts. What the column needs besides (a number
 * on the right, a date on one line, a smaller text) is passed after.
 */
export function adminCell(...more: Parameters<typeof cn>): string {
  return cn("px-3 py-2", ...more);
}

/**
 * Sticky header row for {@link AdminTable}, on a sheet's header like the
 * grid's (`head`, the strong rule under it: docs/brand.md). Its rule is an inset shadow
 * of each cell: a table's borders collapse, and neither a border nor the
 * shadow of its row group follows a header that sticks.
 */
export function AdminTableHead({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <thead
      className={cn(
        "sticky top-0 z-mark bg-head text-left text-xs [&_th]:shadow-[inset_0_-1px_0_0_var(--color-strong-border)]",
        className,
      )}
    >
      {children}
    </thead>
  );
}

/** Keeps a column at the table's end in view while the others scroll. */
const STAYS =
  "sticky right-0 px-3 py-2 before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-border";

/** The head of the column of a row's actions, which stays in view. */
export function ActionsHead() {
  const { t } = useLingui();
  return (
    <th data-stays className={cn(STAYS, "bg-head")}>
      <span className="sr-only">{t`Actions`}</span>
    </th>
  );
}

/** A row's actions, in view wherever the other columns are scrolled. */
export function ActionsCell({ children }: { children: ReactNode }) {
  return (
    <td className={cn(STAYS, "bg-background text-right whitespace-nowrap")}>
      {children}
    </td>
  );
}

/**
 * Range, previous/next, and page-size select for an Administration list.
 * Shown whenever there is at least one row (so the size can be changed
 * before the list grows).
 */
export function AdminPager({
  total,
  offset,
  pageSize,
  onPageSize,
  onPrev,
  onNext,
}: {
  total: number;
  offset: number;
  pageSize: AdminPageSize;
  onPageSize: (size: AdminPageSize) => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const { t } = useLingui();
  if (total <= 0) return null;
  const from = offset + 1;
  const to = Math.min(offset + pageSize, total);
  const page = Math.floor(offset / pageSize) + 1;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>{t`${{ from }}–${{ to }} of ${{ total }}`}</span>
      {total > pageSize ? (
        <>
          <Button
            reads
            size="sm"
            variant="ghost"
            disabled={page <= 1}
            onClick={onPrev}
          >
            {t`Previous`}
          </Button>
          <Button
            reads
            size="sm"
            variant="ghost"
            disabled={offset + pageSize >= total}
            onClick={onNext}
          >
            {t`Next`}
          </Button>
        </>
      ) : null}
      <AdminPageSizeSelect size={pageSize} onChange={onPageSize} />
    </div>
  );
}

/** Page-size select alone, for lists that page by cursor instead of offset. */
export function AdminPageSizeSelect({
  size,
  onChange,
  className,
}: {
  size: AdminPageSize;
  onChange: (size: AdminPageSize) => void;
  className?: string;
}) {
  const { t } = useLingui();
  return (
    <label className={cn("ml-auto flex items-center gap-1.5", className)}>
      <span className="sr-only">{t`Rows per page`}</span>
      <Select
        reads
        aria-label={t`Rows per page`}
        className="h-7 w-auto text-xs"
        value={String(size)}
        onChange={(event) => {
          const next = Number(event.target.value);
          if ((ADMIN_PAGE_SIZES as readonly number[]).includes(next)) {
            onChange(next as AdminPageSize);
          }
        }}
      >
        {ADMIN_PAGE_SIZES.map((value) => (
          <option key={value} value={value}>
            {t`${{ value }} per page`}
          </option>
        ))}
      </Select>
    </label>
  );
}
