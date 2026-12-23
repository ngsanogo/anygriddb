import { Button } from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { RotateCw, TriangleAlert } from "lucide-react";
import { reasonOf, useErrorText } from "../../lib/errors";
import { useSession } from "../../lib/session";
import { RefreshFields } from "../admin/refresh-fields";

/**
 * A view whose rows could not be read: what went wrong, said plainly, and
 * a way to try again. A client's database may be down, slow, or refuse
 * the query; the view never waits for ever.
 */
export function RowsError(props: {
  error: unknown;
  onRetry: () => void;
  /** The client's table, for an administrator to bring its fields in line. */
  tableId?: string;
}) {
  const { t } = useLingui();
  const errorText = useErrorText();
  const session = useSession();
  const { code } = reasonOf(props.error);
  const isAdmin = session.data?.isAdmin === true;
  const changed =
    code === "source_schema_changed" && isAdmin && props.tableId !== undefined;
  // What only an administrator puts right: trying again changes nothing.
  const theirs =
    !isAdmin &&
    (code === "source_schema_changed" || code === "source_table_missing");
  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
    >
      <TriangleAlert className="h-6 w-6 text-danger" aria-hidden />
      <p className="max-w-md text-sm">
        {t`The rows could not be read: ${{ reason: errorText(props.error) }}`}
      </p>
      {theirs ? (
        <p className="max-w-md text-sm text-muted-foreground">
          {t`An administrator can put it right: tell them.`}
        </p>
      ) : null}
      <div className="flex gap-2">
        {changed && props.tableId ? (
          <RefreshFields
            tableId={props.tableId}
            size="sm"
            onDone={props.onRetry}
          />
        ) : null}
        <Button variant="outline" size="sm" onClick={props.onRetry}>
          <RotateCw className="h-4 w-4" aria-hidden />
          {t`Try again`}
        </Button>
      </div>
    </div>
  );
}

/**
 * Rows further down that could not be read, said above the ones shown:
 * their places stay empty, which alone reads as rows that hold nothing.
 * Or all of them shown, and not read again since (`outdated`).
 */
export function LaterRowsError(props: {
  error: unknown;
  outdated: boolean;
  onRetry: () => void;
}) {
  const { t } = useLingui();
  const errorText = useErrorText();
  return (
    <div
      role="alert"
      className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-sm"
    >
      <p className="min-w-0 flex-1">
        {props.outdated
          ? t`These rows may have changed since they were read. ${{ reason: errorText(props.error) }}`
          : t`The rows could not be read: ${{ reason: errorText(props.error) }}`}
      </p>
      <Button variant="outline" size="sm" onClick={props.onRetry}>
        <RotateCw className="h-4 w-4" aria-hidden />
        {t`Try again`}
      </Button>
    </div>
  );
}
