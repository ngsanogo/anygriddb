import { cn, TableScroll, textLink } from "@tableurdb/ui";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { sayAndReport } from "../../lib/act";
import { downloadCsv } from "../../lib/download";
import { useErrorText } from "../../lib/errors";
import { jobFileUrl, type Job } from "../../lib/jobs";
import { nameFromFile } from "../../lib/name-from-file";
import { reach } from "../../lib/reach";
import { refusedCsv, type RefusedFile } from "./refused-csv";

/**
 * What an import did, as the job that ran it says it: read on the import's
 * own page, and in the jobs menu once that page is left.
 */
export type ImportReport = {
  inserted: number;
  updated: number;
  /** Rows that already held what their line says. */
  unchanged: number;
  /** Rows gone from a followed file: in the trash, or left where they are. */
  trashed: number;
  kept: number;
  failed: number;
  errors: Array<{
    line: number;
    column: string;
    /** What the cell held; an automation's run does not keep it. */
    value?: string;
    message: string;
    /** What a client's database refused, as an error code. */
    code?: string;
    detail?: string;
  }>;
  /** Lines a later one with the same key replaced. */
  replaced: number;
  replacedLines: Array<{ line: number; by: number; key: string }>;
  /** Formula cells with no stored value, left empty. */
  emptyFormulas: number;
  /** The refused lines the job keeps for a while, and the file they were in. */
  refused?: { lines: number; filename: string };
};

/** The refused lines a job says it keeps, when it does. */
function refusedOf(
  result: Record<string, unknown> | null,
): ImportReport["refused"] {
  const refused = result?.refused;
  if (typeof refused !== "object" || refused === null) return undefined;
  const { lines, filename } = refused as Record<string, unknown>;
  return typeof lines === "number" && typeof filename === "string"
    ? { lines, filename }
    : undefined;
}

/** The report an import job ends with; missing parts read as empty. */
export function importReport(
  result: Record<string, unknown> | null,
): ImportReport {
  const number = (key: string) =>
    typeof result?.[key] === "number" ? result[key] : 0;
  const errors = Array.isArray(result?.errors)
    ? (result.errors as ImportReport["errors"])
    : [];
  const replacedLines = Array.isArray(result?.replacedLines)
    ? (result.replacedLines as ImportReport["replacedLines"])
    : [];
  return {
    inserted: number("inserted"),
    updated: number("updated"),
    unchanged: number("unchanged"),
    trashed: number("trashed"),
    kept: number("kept"),
    failed: number("failed"),
    errors,
    replaced: number("replaced"),
    replacedLines,
    emptyFormulas: number("emptyFormulas"),
    refused: refusedOf(result),
  };
}

/** The field each column went to, `headers` in the order they were sent. */
export function importedFields(
  result: Record<string, unknown> | null,
  headers: readonly string[],
): Array<{ header: string; column: string }> {
  const columns = Array.isArray(result?.columns) ? result.columns : [];
  return headers.flatMap((header, index) => {
    const column: unknown = columns[index];
    return typeof column === "string" ? [{ header, column }] : [];
  });
}

/** What an import did, in one sentence. */
export function importSentence({
  inserted,
  updated,
  failed,
}: ImportReport): string {
  return plural(inserted, {
    one: `# row added, ${updated} updated, ${failed} rejected.`,
    other: `# rows added, ${updated} updated, ${failed} rejected.`,
  });
}

/** The rows an import found as its lines say, when it did. */
export function leftAsTheyWere({ unchanged }: ImportReport): string {
  return unchanged > 0
    ? plural(unchanged, {
        one: "# row already held what the file says: it was left as it is.",
        other:
          "# rows already held what the file says: they were left as they are.",
      })
    : "";
}

/** What an import left out without refusing it, when it did. */
export function importNotes(report: ImportReport): string[] {
  const {
    trashed,
    kept,
    replaced,
    replacedLines,
    emptyFormulas,
    failed,
    errors,
  } = report;
  const unlistedErrors = Math.max(0, failed - errors.length);
  const unlistedReplaced = Math.max(0, replaced - replacedLines.length);
  return [
    leftAsTheyWere(report),
    trashed > 0
      ? plural(trashed, {
          one: "# row gone from the file was put in the trash.",
          other: "# rows gone from the file were put in the trash.",
        })
      : "",
    kept > 0
      ? plural(kept, {
          one: "# row gone from the file could not be deleted, and stays.",
          other: "# rows gone from the file could not be deleted, and stay.",
        })
      : "",
    replaced > 0
      ? plural(replaced, {
          one: "# line was replaced by a later line with the same key.",
          other: "# lines were replaced by a later line with the same key.",
        })
      : "",
    emptyFormulas > 0
      ? plural(emptyFormulas, {
          one: "# formula had no stored value: its cell stayed empty.",
          other: "# formulas had no stored value: their cells stayed empty.",
        })
      : "",
    unlistedErrors > 0
      ? plural(unlistedErrors, {
          one: "# more rejected row is not listed.",
          other: "# more rejected rows are not listed.",
        })
      : "",
    unlistedReplaced > 0
      ? plural(unlistedReplaced, {
          one: "# more replaced line is not listed.",
          other: "# more replaced lines are not listed.",
        })
      : "",
  ].filter(Boolean);
}

/** What a failed import had already written, when it had. */
export function keptSentence(job: Job): string | undefined {
  const { inserted, updated } = importReport(job.result);
  const kept = inserted + updated;
  return kept > 0
    ? plural(kept, {
        one: "The # row already written is kept.",
        other: "The # rows already written are kept.",
      })
    : undefined;
}

/** Why a line was refused. */
function useLineProblem() {
  const { t } = useLingui();
  const errorText = useErrorText();
  return (error: { code?: string; detail?: string }) =>
    error.code
      ? // Stable code from the job (row_locked) or a client's database
        // refusal (ADR 0028).
        errorText({
          data: { reason: { code: error.code, detail: error.detail } },
        })
      : t`Invalid value for this type`;
}

/** Gives back the lines an import refused, while its job keeps them. */
export function RefusedLines({
  jobId,
  refused,
  className,
}: {
  jobId: string;
  refused: { lines: number; filename: string };
  className?: string;
}) {
  const { t } = useLingui();
  const problem = useLineProblem();
  const errorText = useErrorText();
  async function download() {
    try {
      const response = await reach(jobFileUrl(jobId));
      if (!response.ok) {
        toast.error(t`These rows are no longer kept.`);
        return;
      }
      const file = (await response.json()) as RefusedFile;
      downloadCsv(
        `${nameFromFile(refused.filename)} - ${t`rejected rows`}.csv`,
        `\uFEFF${refusedCsv(file, t`Problem`, problem)}`,
      );
    } catch (cause) {
      sayAndReport(cause, errorText);
    }
  }
  return (
    <button
      type="button"
      className={textLink(cn("inline-flex items-center gap-1", className))}
      onClick={() => void download()}
    >
      <Download className="h-3.5 w-3.5" aria-hidden />
      {plural(refused.lines, {
        one: "Download the rejected row",
        other: "Download the # rejected rows",
      })}
    </button>
  );
}

/** The lines replaced by a later one, and those refused, as tables. */
export function ImportTables({ result }: { result: ImportReport }) {
  const { t } = useLingui();
  const problem = useLineProblem();
  return (
    <>
      {result.replacedLines.length > 0 ? (
        <TableScroll
          label={t`Lines replaced by a later line`}
          both
          className="max-h-40 rounded border border-border"
        >
          <table className="w-full text-xs">
            <caption className="sr-only">{t`Lines replaced by a later line`}</caption>
            <thead className="bg-muted text-left">
              <tr>
                <th className="px-2 py-1">{t`Row`}</th>
                <th className="px-2 py-1">{t`Replaced by row`}</th>
                <th className="px-2 py-1">{t`Key`}</th>
              </tr>
            </thead>
            <tbody>
              {result.replacedLines.map((item) => (
                <tr key={item.line} className="border-t border-border">
                  <td className="px-2 py-1 tabular-nums">{item.line}</td>
                  <td className="px-2 py-1 tabular-nums">{item.by}</td>
                  <td className="px-2 py-1 font-mono">{item.key}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      ) : null}
      {result.errors.length > 0 ? (
        <TableScroll
          label={t`Result`}
          both
          className="max-h-64 rounded border border-border"
        >
          <table className="w-full text-xs">
            <thead className="bg-muted text-left">
              <tr>
                <th className="px-2 py-1">{t`Row`}</th>
                <th className="px-2 py-1">{t`Column`}</th>
                <th className="px-2 py-1">{t`Value`}</th>
                <th className="px-2 py-1">{t`Problem`}</th>
              </tr>
            </thead>
            <tbody>
              {result.errors.map((error, index) => (
                <tr key={index} className="border-t border-border">
                  <td className="px-2 py-1 tabular-nums">{error.line}</td>
                  <td className="px-2 py-1">{error.column}</td>
                  <td className="px-2 py-1 font-mono">{error.value}</td>
                  <td className="px-2 py-1">{problem(error)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      ) : null}
    </>
  );
}

/**
 * The lines an import refused, folded under its line in the jobs menu:
 * where one reads them after leaving the import's page.
 */
export function ImportRefusals({ result }: { result: ImportReport }) {
  const { t } = useLingui();
  const problem = useLineProblem();
  const { failed, errors } = result;
  if (errors.length === 0) return null;
  const unlistedErrors = Math.max(0, failed - errors.length);
  return (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer text-muted-foreground">
        {plural(failed, { one: "# rejected row", other: "# rejected rows" })}
      </summary>
      <ul className="mt-1 flex max-h-48 flex-col gap-1 overflow-y-auto pl-4">
        {errors.map((error, index) => (
          <li key={index} className="break-words">
            {error.value === undefined
              ? t`Row ${{ line: error.line }}, ${{ field: error.column }}. ${{ problem: problem(error) }}`
              : t`Row ${{ line: error.line }}, ${{ field: error.column }}: “${{ value: error.value }}”. ${{ problem: problem(error) }}`}
          </li>
        ))}
        {unlistedErrors > 0 ? (
          <li>
            {plural(unlistedErrors, {
              one: "# more rejected row is not listed.",
              other: "# more rejected rows are not listed.",
            })}
          </li>
        ) : null}
      </ul>
    </details>
  );
}
