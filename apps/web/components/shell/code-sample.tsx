import { Button } from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { Copy } from "lucide-react";
import { useCopy } from "../../lib/clipboard";

/** A command or a program to copy, as it is typed. */
export function CodeSample({ text }: { text: string }) {
  const { t } = useLingui();
  const copy = useCopy();
  return (
    // The button stands beside the sample, never over a line of it.
    <div className="flex items-start gap-2 rounded-sm bg-foreground/95 py-2 pr-2">
      {/* Focusable: a line wider than the column scrolls by keyboard too. */}
      <pre
        tabIndex={0} // NOSONAR: scrollable sample takes the keyboard
        className="min-w-0 flex-1 overflow-x-auto rounded-sm px-3 py-1 text-xs text-background focus-visible:outline-2 focus-visible:outline-ring"
      >
        {text}
      </pre>
      <Button
        size="xs"
        variant="outline"
        className="shrink-0"
        aria-label={t`Copy`}
        onClick={() => copy(text)}
      >
        <Copy className="h-3.5 w-3.5" aria-hidden />
      </Button>
    </div>
  );
}
