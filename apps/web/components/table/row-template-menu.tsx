import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { ChevronDown, LayoutTemplate, Pencil } from "lucide-react";
import { ToolButton } from "./view-tools";

/** The templates a new row may start from, as the bar offers them. */
export type OfferedTemplates = {
  items: ReadonlyArray<{
    id: string;
    name: string;
    values: Readonly<Record<string, unknown>>;
  }>;
  onPick: (values: Readonly<Record<string, unknown>>) => void;
  /** Set for whoever may write them. */
  onManage?: (() => void) | undefined;
};

/** Beside "Add a row": the same, started from a template. */
export function RowTemplateMenu(props: OfferedTemplates) {
  const { t } = useLingui();
  const { items, onManage } = props;
  if (items.length === 0 && !onManage) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <ToolButton aria-label={t`Add a row from a template`}>
          <ChevronDown className="h-3.5 w-3.5" aria-hidden />
        </ToolButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {items.map((item) => (
          <DropdownMenuItem
            key={item.id}
            onSelect={() => props.onPick(item.values)}
          >
            <LayoutTemplate className="h-4 w-4" aria-hidden />
            <span className="max-w-64 truncate">{item.name}</span>
          </DropdownMenuItem>
        ))}
        {onManage ? (
          <>
            {items.length > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem onSelect={onManage}>
              <Pencil className="h-4 w-4" aria-hidden />
              {t`Row templates…`}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
