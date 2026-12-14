import type { ReactNode } from "react";

/**
 * Who holds a role, and what may be changed of it: a person or a group in
 * a list of the base's settings. The name keeps room to be read: where the
 * line is too short for both, the controls go under it.
 */
export function HolderRow(props: {
  /** The avatar or the icon before the name. */
  mark: ReactNode;
  name: string;
  detail?: ReactNode;
  /** The role, its end, the button that takes it back. */
  children: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
      {props.mark}
      <div className="min-w-0 flex-1 basis-32">
        <p className="truncate font-medium">{props.name}</p>
        {props.detail ? (
          <p className="truncate text-xs text-muted-foreground">
            {props.detail}
          </p>
        ) : null}
      </div>
      <div className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-1">
        {props.children}
      </div>
    </li>
  );
}
