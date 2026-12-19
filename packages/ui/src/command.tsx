import { Command as CommandPrimitive, useCommandState } from "cmdk";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

/** Marks an option found elsewhere than in its own text (`found`). */
const FOUND = "ag:found";

/** Case and accents set aside, so "ines" finds "Inès". */
function folded(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("en");
}

/**
 * How well `hay` holds `needle`, once both are folded: a whole match, a
 * start, a word that starts with it, or the letters in a row. Letters
 * scattered through the text are not a match: they would keep a page
 * whose keywords happen to hold them.
 */
function hold(hay: string, needle: string): number {
  const text = folded(hay);
  if (text === needle) return 1;
  if (text.startsWith(needle)) return 0.9;
  if (text.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(needle))) {
    return 0.8;
  }
  return text.includes(needle) ? 0.6 : 0;
}

/**
 * An option is kept when its text, or a keyword, holds what was typed as
 * letters in a row, best match first. One found elsewhere (a row the
 * server found by any of its fields) is kept whatever its text, and comes
 * after every option the text matched: Enter takes what the person named.
 */
export function commandScore(
  value: string,
  search: string,
  keywords?: string[],
): number {
  if (keywords?.includes(FOUND)) return Number.MIN_VALUE;
  const needle = folded(search.trim());
  if (needle.length === 0) return 1;
  let best = hold(value, needle);
  for (const keyword of keywords ?? []) {
    best = Math.max(best, hold(keyword, needle));
  }
  return best;
}

export function Command({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      className={cn("flex flex-col overflow-hidden", className)}
      filter={commandScore}
      {...props}
    />
  );
}

/** What is typed in the command's input. */
export function useCommandSearch(): string {
  return useCommandState((state) => state.search);
}

export function CommandInput({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <CommandPrimitive.Input
      className={cn(
        "h-10 w-full border-b border-border bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** The options. With none left it is hidden: a listbox holds options. */
export function CommandList({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.List>) {
  const empty = useCommandState((state) => state.filtered.count === 0);
  return (
    <CommandPrimitive.List
      hidden={empty}
      className={cn("max-h-80 overflow-y-auto p-1", className)}
      {...props}
    />
  );
}

/**
 * What the command says beside its list: `empty` when what is typed leaves
 * no option, `note` otherwise (a search still going, what it left out). One
 * region, beside `CommandList` and not in it, there before what it says so
 * that it is announced.
 */
export function CommandStatus(props: { empty: ReactNode; note?: ReactNode }) {
  const none = useCommandState((state) => state.filtered.count === 0);
  return (
    <div role="status">
      {none ? (
        <div className="px-3 py-6 text-center text-sm text-muted-foreground">
          {props.empty}
        </div>
      ) : props.note ? (
        <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
          {props.note}
        </p>
      ) : null}
    </div>
  );
}

export function CommandGroup({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      className={cn(
        "[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function CommandItem({
  className,
  found = false,
  keywords,
  ...props
}: ComponentProps<typeof CommandPrimitive.Item> & {
  /** Found elsewhere than in its text: kept, and after the others. */
  found?: boolean;
}) {
  return (
    <CommandPrimitive.Item
      keywords={found ? [...(keywords ?? []), FOUND] : keywords}
      className={cn(
        "flex cursor-default select-none items-center gap-2 rounded px-2 py-1.5 text-sm data-[selected=true]:bg-marked",
        className,
      )}
      {...props}
    />
  );
}
