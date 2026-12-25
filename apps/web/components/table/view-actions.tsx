import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import {
  ChevronDown,
  Database,
  Download,
  GitPullRequestArrow,
  MonitorSmartphone,
  Printer,
  Trash2,
  Upload,
  Webhook,
  Workflow,
  Zap,
} from "lucide-react";
import { ToolButton } from "./view-tools";

export type LocalSettingsProps = {
  locked: boolean;
  /** Keeps what they changed in a copy of the view; unset with nothing to. */
  onKeep: (() => void) | undefined;
};

/**
 * That what the reader sets on this view is theirs alone and does not last,
 * where they may not change the view itself: a mark of the bar, its reason
 * and the way to keep it a click away, rather than a band over the rows.
 */
export function LocalSettings(props: LocalSettingsProps) {
  const { t } = useLingui();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="mr-1 inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <MonitorSmartphone className="h-3.5 w-3.5" aria-hidden />
          <span className="max-md:sr-only">{t`Local settings`}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={t`Local settings`}
        className="max-w-xs text-sm"
      >
        <div className="flex flex-col items-start gap-3">
          <p>
            {props.locked
              ? t`This view is locked: the sort, the filters and the fields you choose here are shown to you alone, until you leave the table.`
              : t`This view is not yours to change: the sort, the filters and the fields you choose here are shown to you alone, until you leave the table.`}
          </p>
          {props.onKeep ? (
            <Button size="sm" variant="outline" onClick={props.onKeep}>
              {t`Keep them in a copy of the view`}
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The table's data: export or print the view's rows, import a file, and
 * the rows deleted. Each is offered only to whoever may; with none, there
 * is no menu.
 */
export function DataMenu(props: {
  onExport?: ((format: "csv" | "json" | "xlsx") => void) | undefined;
  onPrint?: (() => void) | undefined;
  onImport?: (() => void) | undefined;
  onTrash?: (() => void) | undefined;
  /** The changes proposed to the table's rows that wait (ADR 0237). */
  onProposals?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const { onExport: exportTo, onImport: importFile, onTrash } = props;
  const { onProposals } = props;
  if (!exportTo && !importFile && !onTrash && !onProposals) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <ToolButton aria-label={t`Data`}>
          <Database className="h-3.5 w-3.5" aria-hidden />
          <span className="max-md:hidden">{t`Data`}</span>
          <ChevronDown
            className="h-3.5 w-3.5 opacity-60 max-md:hidden"
            aria-hidden
          />
        </ToolButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {exportTo ? (
          <>
            <DropdownMenuItem onSelect={() => exportTo("csv")}>
              <Download className="h-4 w-4" aria-hidden />
              {t`Export view as CSV`}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => exportTo("xlsx")}>
              <Download className="h-4 w-4" aria-hidden />
              {t`Export view to Excel`}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => exportTo("json")}>
              <Download className="h-4 w-4" aria-hidden />
              {t`Export view to JSON`}
            </DropdownMenuItem>
            {props.onPrint ? (
              <DropdownMenuItem onSelect={props.onPrint}>
                <Printer className="h-4 w-4" aria-hidden />
                {t`Print the view`}
              </DropdownMenuItem>
            ) : null}
          </>
        ) : null}
        {importFile ? (
          <>
            {exportTo ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem onSelect={importFile}>
              <Upload className="h-4 w-4" aria-hidden />
              {t`Import a file`}
            </DropdownMenuItem>
          </>
        ) : null}
        {onProposals || onTrash ? (
          <>
            {exportTo || importFile ? <DropdownMenuSeparator /> : null}
            {onProposals ? (
              <DropdownMenuItem onSelect={onProposals}>
                <GitPullRequestArrow className="h-4 w-4" aria-hidden />
                {t`Proposed changes`}
              </DropdownMenuItem>
            ) : null}
            {onTrash ? (
              <DropdownMenuItem onSelect={onTrash}>
                <Trash2 className="h-4 w-4" aria-hidden />
                {t`Row trash`}
              </DropdownMenuItem>
            ) : null}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The table's rules: its automations and its status circuit, each a page
 * of its own, offered only to whoever may change them.
 */
export function RulesMenu(props: {
  onAutomations?: (() => void) | undefined;
  onCircuit?: (() => void) | undefined;
  onWebhooks?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  if (!props.onAutomations && !props.onCircuit && !props.onWebhooks)
    return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <ToolButton aria-label={t`Rules`}>
          <Workflow className="h-3.5 w-3.5" aria-hidden />
          <span className="max-md:hidden">{t`Rules`}</span>
          <ChevronDown
            className="h-3.5 w-3.5 opacity-60 max-md:hidden"
            aria-hidden
          />
        </ToolButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {props.onAutomations ? (
          <DropdownMenuItem onSelect={props.onAutomations}>
            <Zap className="h-4 w-4" aria-hidden />
            {t`Automations`}
          </DropdownMenuItem>
        ) : null}
        {props.onCircuit ? (
          <DropdownMenuItem onSelect={props.onCircuit}>
            <Workflow className="h-4 w-4" aria-hidden />
            {t`Status circuit`}
          </DropdownMenuItem>
        ) : null}
        {props.onWebhooks ? (
          <DropdownMenuItem onSelect={props.onWebhooks}>
            <Webhook className="h-4 w-4" aria-hidden />
            {t`Webhooks`}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
