import { cn, Loading, SkeletonSections } from "@tableurdb/ui";
import { useIsFetching } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useDrawnTogether } from "../../lib/drawn-together";

/**
 * Whether the first reads of the page's parts all came, or were waited for
 * long enough (`useDrawnTogether`). They start once the parts are mounted,
 * after this render: until then nothing is on its way yet, and the page
 * would pass for read at once.
 */
export function usePartsRead(): boolean {
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setStarted(true), 0);
    return () => window.clearTimeout(timer);
  }, []);
  const reading =
    useIsFetching({ predicate: (query) => query.state.data === undefined }) > 0;
  return useDrawnTogether(!started || reading);
}

/**
 * A page made of sections that each read on their own, shown once they all
 * came: each arrival pushed the sections under it down while the page was
 * read. The sections are laid out at once, unseen, so that their reads
 * start; the shape of a page of sections stands over them meanwhile. A read
 * that hangs does not keep the page blank (`useDrawnTogether`).
 *
 * Not for a page that puts the keyboard in a field as it opens, nor one
 * that raises an alert then: neither works on what is not seen.
 */
export function DrawnTogether({
  children,
  shape,
}: {
  children: ReactNode;
  /** What stands for the page while it waits: ruled sections by default. */
  shape?: ReactNode;
}) {
  const drawn = usePartsRead();
  return (
    <div className="relative flex flex-col">
      <div className={cn("flex flex-col", !drawn && "invisible")}>
        {children}
      </div>
      {drawn ? null : (
        <Loading className="absolute inset-x-0 top-0">
          {shape ?? <SkeletonSections />}
        </Loading>
      )}
    </div>
  );
}
