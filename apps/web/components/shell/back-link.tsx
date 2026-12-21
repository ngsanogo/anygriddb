import { Link, type LinkComponentProps } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The link back to where a page belongs, over its title (`NotebookPage`'s
 * `back`): an entity's list, a base, Administration. One look everywhere,
 * a target of 24 pixels.
 */
export function BackLink({
  children,
  ...link
}: Omit<LinkComponentProps, "children" | "className"> & {
  children: ReactNode;
}) {
  return (
    <Link
      {...link}
      className="inline-flex min-h-6 w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {children}
    </Link>
  );
}
