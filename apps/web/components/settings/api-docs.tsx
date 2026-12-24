import { apiValueExample, MCP_TOOLS, takesApiWrites } from "@tableurdb/core";
import { Button, cn, partHeading, TableScroll, textLink } from "@tableurdb/ui";
import { Copy, ExternalLink } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useCopy } from "../../lib/clipboard";
import { useCatalog } from "../../lib/session";
import type { CatalogColumn, CatalogTable } from "../../lib/types";
import { FIELD_LABELS, FieldIcon } from "../fields/field-meta";
import { useLingui } from "@lingui/react/macro";
import { raw } from "../../lib/known-text";
import { sortRows } from "../../lib/sort-rows";
import { useColumnSort } from "../sort-header";
import { NotebookPage, PageTabs, RuledSection } from "../shell/notebook-page";
import { ApiConsole } from "./api-console";

type Tab = "guide" | "try" | "mcp";

/** A value a field takes, as the guide shows it; `text` in the reader's language. */
function example(column: CatalogColumn, text: string): unknown {
  const options = (
    column.config as { options?: Array<{ name: string }> }
  ).options?.map((option) => option.name);
  return apiValueExample(
    {
      fieldType: column.fieldType,
      kind: column.kind,
      ...(options ? { options } : {}),
    },
    text,
  );
}

/** What the reader's own calls do with a field: not all they see is theirs to change. */
function writing(
  table: CatalogTable,
  column: CatalogColumn,
): "yes" | "no" | "computed" {
  const { fieldType, relation } = column;
  if (!takesApiWrites({ fieldType })) return "computed";
  const external = table.external !== null;
  return column.access === "write" &&
    takesApiWrites({ fieldType, relation, external })
    ? "yes"
    : "no";
}

function Code({ text }: { text: string }) {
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

export function ApiDocs({ baseId }: { baseId: string }) {
  const { t } = useLingui();
  const catalog = useCatalog();
  const base = catalog.data?.find((item) => item.id === baseId);
  const [tableId, setTableId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("guide");
  const fieldSort = useColumnSort<
    "key" | "label" | "type" | "write" | "example"
  >();
  if (!base) return null;
  const origin = window.location.origin;
  const text = t`Some text`;
  const tabs: Array<{ value: Tab; label: string }> = [
    { value: "guide", label: t`Guide` },
    { value: "try", label: t`Try it` },
    { value: "mcp", label: t`MCP (AI)` },
  ];
  const table =
    base.tables.find((item) => item.id === tableId) ?? base.tables[0];
  const writable = (column: CatalogColumn) =>
    table !== undefined && writing(table, column) === "yes";
  const fields = sortRows(
    table?.columns ?? [],
    fieldSort.sort,
    (column, key) => {
      if (key === "key") return column.name;
      if (key === "label") return column.label;
      if (key === "type") return column.fieldType;
      if (key === "write") return writable(column) ? 1 : 0;
      const sample = example(column, text);
      if (
        sample === null ||
        sample === undefined ||
        typeof sample === "string" ||
        typeof sample === "number" ||
        typeof sample === "boolean"
      ) {
        return sample === null || sample === undefined ? "" : String(sample);
      }
      return JSON.stringify(sample);
    },
    (column) => column.name,
  );
  // What a row may be found by: a client's table keeps no such field.
  const key = table?.columns.find(
    (column) => column.isUnique && writable(column),
  );
  const sample = Object.fromEntries(
    (table?.columns.filter(writable) ?? [])
      .slice(0, 4)
      .map((column) => [column.name, example(column, text)]),
  );
  return (
    <NotebookPage
      width="wide"
      title={t`${{ name: base.name }} API`}
      description={
        <>
          {t`REST at ${{ url: `${origin}/api/v1` }}. Authenticate with a token: Authorization: Bearer tdb_…`}{" "}
          <Link to="/settings" className={textLink()}>
            {t`Create a token`}
          </Link>
        </>
      }
      action={
        <a
          className={textLink(
            "inline-flex shrink-0 items-center gap-1 text-sm",
          )}
          href={`/api/v1/bases/${baseId}/openapi.json`}
          target="_blank"
          rel="noopener noreferrer"
        >
          OpenAPI 3.1 <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      }
    >
      <PageTabs tabs={tabs} value={tab} onChange={setTab} panelId="api-panel" />
      <div
        role="tabpanel"
        id="api-panel"
        aria-labelledby={`api-panel-tab-${tab}`}
      >
        {base.tables.length === 0 && tab !== "mcp" ? (
          <p className="mt-4 text-sm text-muted-foreground">
            {t`This base has no table: the API has nothing to read yet.`}
          </p>
        ) : null}
        {tab === "mcp" ? <McpGuide origin={origin} /> : null}
        {tab !== "mcp" && table ? (
          <RuledSection title={t`Table`}>
            <div className="flex flex-wrap gap-1">
              {base.tables.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.id === table.id}
                  onClick={() => setTableId(item.id)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-sm",
                    item.id === table.id
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border hover:bg-muted",
                  )}
                >
                  {item.name}
                </button>
              ))}
            </div>
          </RuledSection>
        ) : null}
        {tab === "try" && table ? (
          <ApiConsole key={table.id} tableId={table.id} sample={sample} />
        ) : null}
        {tab === "guide" && table ? (
          <>
            <RuledSection title={t`${{ name: table.name }} fields`}>
              <TableScroll label={t`${{ name: table.name }} fields`}>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      {fieldSort.header("key", t`Key`, "pl-0")}
                      {fieldSort.header("label", t`Label`)}
                      {fieldSort.header("type", t`Type`)}
                      {fieldSort.header("write", t`Write`)}
                      {fieldSort.header("example", t`Example`)}
                    </tr>
                  </thead>
                  <tbody>
                    {fields.map((column) => (
                      <tr
                        key={column.name}
                        className="border-t border-rule align-middle [&>td]:px-2 [&>td]:py-1.5 [&>td:first-child]:pl-0"
                      >
                        <td className="font-mono text-xs whitespace-nowrap">
                          {column.name}
                        </td>
                        <td>{column.label}</td>
                        <td className="whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <FieldIcon fieldType={column.fieldType} />
                            {t(
                              FIELD_LABELS[column.fieldType] ??
                                raw(column.fieldType),
                            )}
                          </span>
                        </td>
                        <td className="whitespace-nowrap">
                          {writable(column)
                            ? t`Yes`
                            : writing(table, column) === "computed"
                              ? t`Computed`
                              : t`Read only`}
                        </td>
                        <td className="font-mono text-xs whitespace-nowrap">
                          {writable(column)
                            ? JSON.stringify(example(column, text))
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            </RuledSection>
            <RuledSection
              title={t`Read rows`}
              description={t`Parameters: limit (1000 at most), after, offset, view, sort (list, - for descending), fields, search, fieldKey=label, filter (JSON tree). To read every row, send back the next of each page as after, until it is null: without a sort, none is missed when others are deleted meanwhile.`}
            >
              <Code
                text={`curl -H "Authorization: Bearer $TABLEURDB_TOKEN" \\\n  "${origin}/api/v1/tables/${table.id}/records?limit=50&sort=-${table.columns[0]?.name ?? "id"}"`}
              />
              <Code
                text={`curl -G -H "Authorization: Bearer $TABLEURDB_TOKEN" "${origin}/api/v1/tables/${table.id}/records" \\\n  --data-urlencode 'filter={"conjunction":"and","conditions":[{"column":"${table.columns[0]?.name ?? "id"}","op":"is_not_empty"}]}'`}
              />
            </RuledSection>
            {table.external ? null : (
              <RuledSection
                title={t`Keep a copy in step`}
                description={t`Ask once without since for the place of now, read every row, then send back the next of each answer as since: you are given the rows added or changed, as they are now, and the ids of those gone. Ask again at once while more is true. What changed while your program was down is told when it asks again. Not told to a token that reads some rows only; 410 changes_lost means the copy starts again from every row.`}
              >
                <Code
                  text={`curl -H "Authorization: Bearer $TABLEURDB_TOKEN" \\\n  "${origin}/api/v1/tables/${table.id}/changes?since=$NEXT"`}
                />
              </RuledSection>
            )}
            <RuledSection
              title={t`Create or update`}
              description={t`PATCH takes the same shape with an id per row; DELETE takes ?records=id1,id2. 100 rows per call. X-Reason header for fields that require a reason.`}
            >
              <Code
                text={`curl -X POST -H "Authorization: Bearer $TABLEURDB_TOKEN" -H "Content-Type: application/json" \\\n  "${origin}/api/v1/tables/${table.id}/records" \\\n  -d '${JSON.stringify({ records: [{ fields: sample }], typecast: true })}'`}
              />
              <p className="text-sm text-muted-foreground">
                {t`To keep a table in step with another system, POST to records/by-key and name in key a field of unique values: the row that holds each value is changed, and one is created where none does. Every row is written, or none is.`}
              </p>
              {key ? (
                <Code
                  text={`curl -X POST -H "Authorization: Bearer $TABLEURDB_TOKEN" -H "Content-Type: application/json" \\\n  "${origin}/api/v1/tables/${table.id}/records/by-key" \\\n  -d '${JSON.stringify({ key: key.name, records: [{ fields: { ...sample, [key.name]: example(key, text) } }], typecast: true })}'`}
                />
              ) : null}
            </RuledSection>
          </>
        ) : null}
      </div>
    </NotebookPage>
  );
}

/** How to connect an AI the operator runs: the endpoint, its clients. */
function McpGuide({ origin }: { origin: string }) {
  const { t } = useLingui();
  const endpoint = `${origin}/mcp`;
  return (
    <RuledSection title={t`Connect an AI (MCP)`}>
      <p className="text-sm text-muted-foreground">
        {t`TableurDB embeds no model: the AI you run (Claude, Cursor, Ollama with an MCP client…) connects to the instance's MCP server. It reads and writes rows with the token's rights, never more than yours; no administration, no schema. A read-only token offers it reading only. A token that writes deletes rows only when Allow deleting rows is ticked.`}
      </p>
      <h3 className={partHeading()}>{t`Address (Streamable HTTP)`}</h3>
      <Code text={`${endpoint}\nAuthorization: Bearer tdb_…`} />
      <h3 className={partHeading()}>Claude Code</h3>
      <Code
        text={`claude mcp add --transport http tableurdb ${endpoint} \\\n  --header "Authorization: Bearer tdb_…"`}
      />
      <h3
        className={partHeading()}
      >{t`Cursor, and other clients that take an address`}</h3>
      <Code
        text={JSON.stringify(
          {
            mcpServers: {
              tableurdb: {
                url: endpoint,
                headers: { Authorization: "Bearer tdb_…" },
              },
            },
          },
          null,
          2,
        )}
      />
      <h3
        className={partHeading()}
      >{t`Claude Desktop, and other clients that start a program`}</h3>
      <p className="text-xs text-muted-foreground">
        {t`Their file takes no address: mcp-remote, which needs Node.js, connects them to this instance.`}
      </p>
      <Code
        text={JSON.stringify(
          {
            mcpServers: {
              tableurdb: {
                command: "npx",
                // The header comes from the environment: some clients cut an
                // argument at its spaces.
                args: [
                  "-y",
                  "mcp-remote",
                  endpoint,
                  "--header",
                  "Authorization:${AUTHORIZATION}",
                ],
                env: { AUTHORIZATION: "Bearer tdb_…" },
              },
            },
          },
          null,
          2,
        )}
      />
      <p className="text-xs text-muted-foreground">
        {t`If the instance uses its own certificate authority, tell the client about it: download it, then start the client with NODE_EXTRA_CA_CERTS pointing at that file.`}{" "}
        <a className={textLink()} href="/tls/authority.crt">
          authority.crt
        </a>
      </p>
      <p className="text-xs text-muted-foreground">
        {t`Tools: ${{ tools: MCP_TOOLS.join(", ") }}.`}
      </p>
    </RuledSection>
  );
}
