import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { EmptyState, notebookFrame } from "./notebook-page";

const WAY_OUT =
  "text-sm text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring";

/**
 * What a page says of a base or a table the reader's catalog does not
 * hold: gone, or never shared with them. It offers a way out, which the
 * navigation gives too but a phone folds away: the base, for a table of a
 * base still theirs (`baseId`), or else the home page.
 */
export function NotShared(props: { table?: boolean; baseId?: string }) {
  const { t } = useLingui();
  return (
    <div className="flex-1 overflow-y-auto">
      <div className={notebookFrame()}>
        <EmptyState
          title={
            props.table
              ? t`This table is not available.`
              : t`This base is not available.`
          }
          description={
            props.table
              ? t`This table does not exist or is not shared with you.`
              : t`This base does not exist or is not shared with you.`
          }
          action={
            props.baseId ? (
              <Link
                to="/b/$baseId"
                params={{ baseId: props.baseId }}
                className={WAY_OUT}
              >
                {t`Open the base`}
              </Link>
            ) : (
              <Link to="/" className={WAY_OUT}>
                {t`Back to home`}
              </Link>
            )
          }
        />
      </div>
    </div>
  );
}
