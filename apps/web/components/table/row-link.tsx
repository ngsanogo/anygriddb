import { textLink } from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

/** A row a log names, by its title, which opens it; one deleted since says so. */
export function RowLink(props: {
  baseId: string;
  tableId: string;
  row: { id: string; title: string | null };
}) {
  const { t } = useLingui();
  const { baseId, tableId, row } = props;
  if (row.title === null) {
    return <span className="text-muted-foreground">{t`Deleted row`}</span>;
  }
  return (
    <Link
      to="/b/$baseId/t/$tableId/{-$viewId}"
      params={{ baseId, tableId }}
      search={{ row: row.id }}
      className={textLink("break-words")}
    >
      {row.title}
    </Link>
  );
}
