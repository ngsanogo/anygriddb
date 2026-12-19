import {
  cn,
  Loading,
  Skeleton,
  SkeletonRows,
  SkeletonText,
} from "@anygriddb/ui";
import type { LucideIcon } from "lucide-react";
import { type KeyboardEvent, type ReactNode } from "react";

/** The column every notebook page shares, so a title never moves. */
export function notebookFrame(
  width: "page" | "wide" = "page",
  className?: string,
) {
  return cn(
    "mx-auto flex w-full flex-col px-4 py-8 md:px-8 md:py-10",
    width === "page" && "max-w-4xl",
    width === "wide" && "max-w-6xl",
    className,
  );
}

/**
 * A page of the notebook (`docs/brand.md`): the desk around one column
 * and a large title. Home, a base's home, settings, and dashboards share
 * the same column, so a title never moves from one page to the next;
 * `wide` is for the pages that hold a table of many columns
 * (administration, the API page).
 */
export function NotebookPage({
  title,
  description,
  action,
  back,
  children,
  className,
  width = "page",
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** The link back to where the page belongs, over its title. */
  back?: ReactNode;
  children: ReactNode;
  className?: string;
  width?: "page" | "wide";
}) {
  return (
    <div className={notebookFrame(width, className)}>
      {back ? <div className="mb-4">{back}</div> : null}
      {/* A title keeps the room of a few words: what is done from the page
          goes under it rather than leave it one word a line. */}
      <header className="flex flex-wrap items-end gap-4">
        <div className="min-w-[min(100%,16rem)] flex-1">
          <h1 className="text-display leading-tight font-semibold">{title}</h1>
          {description ? (
            <p className="mt-2 text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </header>
      <div className="mt-3 flex flex-col">{children}</div>
    </div>
  );
}

/**
 * The shape of a notebook page while it loads: the same column, so the
 * title does not jump when the page arrives.
 */
export function NotebookWait() {
  return (
    <Loading className="flex-1 overflow-hidden">
      <div className={notebookFrame()}>
        <Skeleton className="h-8 w-56" />
        <SkeletonText lines={2} className="mt-2 max-w-xl" />
        <div className="mt-10">
          <SkeletonRows rows={4} columns={3} />
        </div>
      </div>
    </Loading>
  );
}

/** The views of a notebook page, as tabs underlined on the page's rule. */
export function PageTabs<T extends string>({
  tabs,
  value,
  onChange,
  panelId,
}: {
  tabs: ReadonlyArray<{ value: T; label: string; icon?: LucideIcon }>;
  value: T;
  onChange: (value: T) => void;
  /** The panel the tabs open, named by the tab in use. */
  panelId: string;
}) {
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (tabs.length === 0) return;
    const at = tabs.findIndex((tab) => tab.value === value);
    if (at < 0) return;
    let next: number;
    if (event.key === "ArrowRight") next = (at + 1) % tabs.length;
    else if (event.key === "ArrowLeft") {
      next = (at - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    const chosen = tabs[next];
    if (!chosen) return;
    event.preventDefault();
    onChange(chosen.value);
    const buttons =
      event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]');
    buttons[next]?.focus();
  };
  return (
    <div
      role="tablist"
      className="mt-4 flex gap-1 overflow-x-auto border-b border-rule"
      onKeyDown={move}
    >
      {tabs.map(({ value: id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`${panelId}-tab-${id}`}
          aria-controls={panelId}
          aria-selected={value === id}
          tabIndex={value === id ? 0 : -1}
          onClick={() => onChange(id)}
          className={cn(
            "-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm",
            value === id
              ? "border-primary font-medium"
              : "border-unseen text-muted-foreground hover:text-foreground",
          )}
        >
          {Icon ? <Icon className="h-4 w-4" aria-hidden /> : null}
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * A ruled section: label and description on the left, controls on the
 * right, or under them where the section itself is narrow: what it has
 * beside the navigation, not the window's width. Used on account, base,
 * and admin settings.
 */
export function RuledSection({
  title,
  description,
  status,
  children,
  className,
}: {
  title: string;
  description?: string;
  /** How the section's last change went (`SavedHere`), under its title. */
  status?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("@container border-b border-rule py-7", className)}>
      <div className="grid gap-x-10 gap-y-3 @xl:grid-cols-[12rem_minmax(0,1fr)]">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {description ? (
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          ) : null}
          {status ? <div className="mt-2">{status}</div> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-3">{children}</div>
      </div>
    </section>
  );
}

/**
 * Empty end of a page: one short line and at most one primary action.
 */
export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-3 border-b border-rule py-10",
        className,
      )}
    >
      <p className="text-sm font-medium">{title}</p>
      {description ? (
        <p className="max-w-prose text-sm text-muted-foreground">
          {description}
        </p>
      ) : null}
      {action}
    </div>
  );
}
