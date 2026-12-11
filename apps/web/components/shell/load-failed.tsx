import { Button, cn } from "@anygriddb/ui";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { RotateCw, TriangleAlert } from "lucide-react";
import { hasReason, useErrorText } from "../../lib/errors";
import { retryFailedReads } from "../../lib/failed-reads";

/**
 * A page whose data could not be loaded: why, when the server said so,
 * and a way to try again, rather than a spinner that never stops, or an
 * empty list, while the API restarts or the network is gone. Trying again
 * asks once more every read on screen that failed (`retryFailedReads`),
 * those of the page's other parts too.
 */
export function LoadFailed(props: {
  error: unknown;
  /** The whole window, before the app's frame exists. */
  fullScreen?: boolean;
  /**
   * One part of a page that shows the rest: said where that part stands,
   * on one line, and not as the whole page's.
   */
  part?: boolean;
}) {
  const { t } = useLingui();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const reason = hasReason(props.error) ? errorText(props.error) : null;
  const retry = (
    <Button
      reads
      variant="outline"
      size="sm"
      onClick={() => void retryFailedReads(queryClient)}
    >
      <RotateCw className="h-4 w-4" aria-hidden />
      {t`Try again`}
    </Button>
  );
  if (props.part) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
      >
        <TriangleAlert className="h-4 w-4 shrink-0 text-danger" aria-hidden />
        <p className="min-w-0 flex-1">
          {reason
            ? t`This part of the page could not be loaded: ${{ reason }}`
            : t`This part of the page could not be loaded. Check your connection, then try again.`}
        </p>
        {retry}
      </div>
    );
  }
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center",
        props.fullScreen && "h-screen",
      )}
    >
      <TriangleAlert className="h-6 w-6 text-danger" aria-hidden />
      <p className="max-w-md text-sm">
        {reason
          ? t`This page could not be loaded: ${{ reason }}`
          : t`This page could not be loaded. Check your connection, then try again.`}
      </p>
      {retry}
    </div>
  );
}
