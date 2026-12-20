import {
  type FilterGroup,
  formWindowNeverOpens,
  rowError,
  rowFormat,
  rowHidden,
  visibleFormFields,
  ownValue,
} from "@anygriddb/core";
import {
  Button,
  cn,
  Input,
  Loading,
  Select,
  SkeletonRows,
} from "@anygriddb/ui";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Search } from "lucide-react";
import { useEffect, useState, type SubmitEvent } from "react";
import { trpc, useTRPC } from "../../lib/trpc";
import type { CatalogColumn, Collaborator } from "../../lib/types";
import { CellValueView } from "../fields/cell-value";
import { formatClass } from "../table/cell-format";
import { drawnFields } from "../views/card-fields";
import { formPrefill } from "../views/form-prefill";
import { formRedirectAfterSubmit } from "../views/form-redirect";
import { FormFiles } from "../views/form-files";
import { formFileUrl, sendFile, type SentFile } from "../../lib/send-file";
import { readFormAnswers } from "../views/form-answers";
import {
  describedBy,
  FormField,
  formFieldIds,
  FormProblems,
  focusFormField,
  useAnswerProblemText,
} from "../views/form-field";
import { FieldInput, FORM_TIME_ZONE, formKinds } from "../views/form-view";
import { blankAnswer, editingOf } from "../fields/field-editing";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useErrorText } from "../../lib/errors";
import { InstanceMark } from "../brand/instance-mark";
import { AboutButton } from "../shell/about-dialog";
import { SortHeader } from "../sort-header";
import { LoadFailed } from "../shell/load-failed";
import { ShareOpened, useShareAccess } from "./share-access";
import { readingIn } from "../../lib/cell-reading";
import { useLocale } from "../../lib/i18n";
import { intlLocale } from "../../lib/format";
import { useNarrowScreen } from "../../lib/narrow-screen";

const NO_PEOPLE: ReadonlyMap<string, Collaborator> = new Map();
const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

type FormField = {
  column: string;
  label?: string;
  description?: string;
  required?: boolean;
  hidden?: boolean;
  showIf?: FilterGroup;
};
type FormConfig = {
  title?: string;
  description?: string;
  submitLabel?: string;
  successMessage?: string;
  redirectUrl?: string;
  allowAnother?: boolean;
  openFrom?: string;
  openUntil?: string;
  fields?: FormField[];
};

/**
 * What a form says in place of its fields outside the time it takes
 * answers: when it opens, or that it has closed, in the reader's own
 * words for a date.
 */
function FormClosed({
  window,
  form,
}: {
  window: "not_yet" | "ended";
  form: FormConfig;
}) {
  const { t } = useLingui();
  const { locale } = useLocale();
  const said = (instant: string | undefined) =>
    instant === undefined
      ? undefined
      : new Date(instant).toLocaleString(intlLocale(locale), {
          dateStyle: "long",
          timeStyle: "short",
        });
  const opens = said(form.openFrom);
  // A window that never opens has no day it closed on.
  const closed = formWindowNeverOpens(form) ? undefined : said(form.openUntil);
  return (
    <p
      role="status"
      className="mt-6 rounded-sm border border-border bg-muted/40 p-4 text-sm"
    >
      {window === "not_yet"
        ? opens
          ? t`This form takes answers from ${{ when: opens }}.`
          : t`This form does not take answers yet.`
        : closed
          ? t`This form took answers until ${{ when: closed }}. It is closed.`
          : t`This form is closed.`}
    </p>
  );
}

function PublicForm({
  token,
  access,
  columns,
  form,
}: {
  token: string;
  access: string | undefined;
  columns: CatalogColumn[];
  form: FormConfig;
}) {
  const { t } = useLingui();
  const { locale } = useLocale();
  const errorText = useErrorText();
  // A link may fill fields of the form, and hide the ones it fills; the
  // server checks the answer as if it had been typed.
  const [prefill] = useState(() =>
    formPrefill(
      window.location.search,
      columns.filter(
        (column) =>
          !form.fields?.length ||
          form.fields.some((field) => field.column === column.name),
      ),
    ),
  );
  const [values, setValues] = useState<
    Record<string, string | string[] | boolean>
  >(() => prefill.values);
  // The files each attachment field sent, shown by name; the answer names
  // their keys (`values`).
  const [sent, setSent] = useState<Record<string, SentFile[]>>({});
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fieldOf = (name: string) =>
    form.fields?.find((field) => field.column === name);
  // A changed answer clears what the last submit said about the answers.
  // What is wrong with each answer, by its field, once the form was sent.
  const [problems, setProblems] = useState<Record<string, string>>({});
  const problemText = useAnswerProblemText();
  const answer = (name: string, value: string | string[] | boolean) => {
    setError("");
    setValues((current) => ({ ...current, [name]: value }));
    setProblems(({ [name]: _gone, ...rest }) => rest);
  };
  // Fields hidden by their condition are not shown, required, or sent;
  // the server decides the same way.
  const visible = new Set(
    visibleFormFields(
      form.fields?.length
        ? form.fields
        : columns.map((column) => ({ column: column.name })),
      values,
      { kinds: formKinds(columns), timeZone: FORM_TIME_ZONE },
    ),
  );
  // Nobody's people are shown to a stranger: a link asks for none.
  const usable = columns.filter(
    (column) =>
      editingOf(column.fieldType).by !== "people" && visible.has(column.name),
  );
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setError("");
    const read = readFormAnswers(
      usable.map((column) => ({
        column,
        label: fieldOf(column.name)?.label || column.label,
        required: fieldOf(column.name)?.required === true,
      })),
      values,
      // What a link filled is not in the reader's language.
      { reading: readingIn(locale), given: prefill.values },
    );
    // A field the link fills and hides is not drawn: it is said at the foot.
    const drawn = read.problems.filter(
      (problem) => !prefill.hidden.has(problem.column),
    );
    const hidden = read.problems.find((problem) =>
      prefill.hidden.has(problem.column),
    );
    setProblems(
      Object.fromEntries(
        drawn.map((problem) => [problem.column, problemText(problem)]),
      ),
    );
    if (hidden) setError(problemText(hidden));
    if (drawn[0]) focusFormField(drawn[0].column);
    if (read.problems.length > 0) return;
    const out = read.values;
    setBusy(true);
    try {
      await trpc.share.submit.mutate({
        token,
        access,
        values: out as never,
        timeZone: FORM_TIME_ZONE,
      });
      if (formRedirectAfterSubmit(form.redirectUrl)) return;
      setDone(true);
      setValues(prefill.values);
      setSent({});
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }
  const drawn = usable.filter((column) => !prefill.hidden.has(column.name));
  if (done) {
    return (
      <div
        role="status"
        tabIndex={-1}
        ref={(node) => node?.focus()}
        className="flex flex-col items-center gap-3 py-10 text-center"
      >
        <CheckCircle2 className="h-10 w-10 text-primary" aria-hidden />
        <p>{form.successMessage || t`Thank you, your response was saved.`}</p>
        {form.allowAnother !== false ? (
          <Button variant="outline" onClick={() => setDone(false)}>
            {t`Submit another response`}
          </Button>
        ) : null}
      </div>
    );
  }
  if (drawn.length === 0 && prefill.hidden.size === 0) {
    return (
      <p role="status" className="mt-6 text-sm text-muted-foreground">
        {t`This form asks nothing of a visitor.`}
      </p>
    );
  }
  return (
    <form className="mt-6 flex flex-col gap-4" noValidate onSubmit={submit}>
      {drawn.map((column) => {
        const field = fieldOf(column.name);
        return (
          <FormField
            key={column.name}
            name={column.name}
            label={field?.label || column.label}
            description={field?.description || column.description}
            required={Boolean(field?.required)}
            labelClassName="text-sm text-foreground"
            error={ownValue(problems, column.name)}
          >
            {column.fieldType === "attachment" ? (
              <FormFiles
                id={formFieldIds(column.name).id}
                labelId={formFieldIds(column.name).label}
                descriptionId={describedBy(
                  column.name,
                  Boolean(field?.description || column.description),
                  Boolean(ownValue(problems, column.name)),
                )}
                required={field?.required === true}
                files={ownValue(sent, column.name) ?? []}
                onChange={(files) => {
                  setSent((current) => ({
                    ...current,
                    [column.name]: files,
                  }));
                  answer(
                    column.name,
                    files.map((file) => file.key),
                  );
                }}
                send={(file) =>
                  sendFile(
                    formFileUrl(token, column.name),
                    file,
                    access ? { "x-share-access": access } : undefined,
                  )
                }
              />
            ) : (
              <FieldInput
                column={column}
                required={field?.required === true}
                described={Boolean(field?.description || column.description)}
                invalid={Boolean(ownValue(problems, column.name))}
                people={NO_PEOPLE}
                value={
                  ownValue(values, column.name) ?? blankAnswer(column.fieldType)
                }
                onChange={(value) => answer(column.name, value)}
              />
            )}
          </FormField>
        );
      })}
      <FormProblems count={Object.keys(problems).length} />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={busy} className="self-start">
        {form.submitLabel || t`Submit`}
      </Button>
    </form>
  );
}

/** The order a visitor chose for a link's rows, if any. */
type RowsOrder = { column: string; direction: "asc" | "desc" } | null;

/**
 * The order of a link's cards, which have no heading to sort by: a
 * field, then its direction, or the view's own order.
 */
function CardsOrder(props: {
  columns: readonly CatalogColumn[];
  order: RowsOrder;
  onOrder: (order: RowsOrder) => void;
}) {
  const { t } = useLingui();
  const { order, onOrder } = props;
  return (
    <div className="flex min-w-0 items-center gap-1.5 max-md:basis-full">
      <Select
        aria-label={t`Sort`}
        className="h-8 min-w-0 max-md:flex-1"
        value={order?.column ?? ""}
        onChange={(event) => {
          const column = event.target.value;
          onOrder(
            column ? { column, direction: order?.direction ?? "asc" } : null,
          );
        }}
      >
        <option value="">{t`The view's order`}</option>
        {props.columns.map((column) => (
          <option key={column.name} value={column.name}>
            {column.label}
          </option>
        ))}
      </Select>
      {order ? (
        <Select
          aria-label={t`Order`}
          className="h-8 w-28 shrink-0"
          value={order.direction}
          onChange={(event) =>
            onOrder({
              column: order.column,
              direction: event.target.value === "desc" ? "desc" : "asc",
            })
          }
        >
          <option value="asc">{t`A → Z`}</option>
          <option value="desc">{t`Z → A`}</option>
        </Select>
      ) : null}
    </div>
  );
}

/** No table: the disabled query of a view's link names none. */
const NO_TABLE = "00000000-0000-0000-0000-000000000000";

/** How many fields a card shows beside its title, until more are asked for. */
const CARD_FIELDS = 5;

/**
 * A link's rows, read-only: a view's, or, with `tableId`, one table of a
 * base's link (ROADMAP row 93).
 */
export function PublicRows({
  token,
  access,
  tableId,
  columns,
  allowCopy,
  cards,
  titleColumn,
  cardFields,
}: {
  token: string;
  access: string | undefined;
  tableId?: string;
  columns: CatalogColumn[];
  allowCopy: boolean;
  cards: boolean;
  titleColumn?: string;
  cardFields?: string[];
}) {
  const { t } = useLingui();
  const { locale } = useLocale();
  const api = useTRPC();
  const [limit, setLimit] = useState(100);
  const [order, setOrder] = useState<RowsOrder>(null);
  // A phone has no room for a grid's columns: its rows are cards, as in
  // the app.
  const narrow = useNarrowScreen();
  const asCards = cards || narrow;
  const [allFields, setAllFields] = useState(false);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const page = {
    token,
    access,
    limit,
    offset: 0,
    search: debounced || undefined,
    timeZone: TIME_ZONE,
    sort: order ? [order] : undefined,
  };
  // The rows shown stay while others are read: the next hundred, another
  // order, what a search finds. The list went back to its top otherwise.
  const viewRows = useQuery({
    ...api.share.rows.queryOptions(page),
    enabled: !tableId,
    placeholderData: keepPreviousData,
  });
  const baseRows = useQuery({
    ...api.share.baseRows.queryOptions({
      ...page,
      tableId: tableId ?? NO_TABLE,
    }),
    enabled: Boolean(tableId),
    placeholderData: keepPreviousData,
  });
  const rows = tableId ? baseRows : viewRows;
  const primary = columns.find((column) => column.isPrimary) ?? columns[0];
  const titleField =
    (titleColumn
      ? columns.find((column) => column.name === titleColumn)
      : undefined) ?? primary;
  const detailColumns = cardFields?.length
    ? cardFields
        .map((name) => columns.find((column) => column.name === name))
        .filter((column): column is CatalogColumn => Boolean(column))
        .filter((column) => column !== titleField)
    : columns
        .filter((column) => column !== titleField)
        .slice(0, allFields ? undefined : CARD_FIELDS);
  // What a card leaves out, the visitor can ask for: nothing opens a row.
  const more = cardFields?.length
    ? 0
    : columns.length - (titleField ? 1 : 0) - CARD_FIELDS;
  const list = rows.data?.rows ?? [];
  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col",
        !allowCopy && "select-none",
      )}
      onCopy={(event) => !allowCopy && event.preventDefault()}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-2">
        <div className="relative max-md:min-w-0 max-md:flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 opacity-50"
            aria-hidden
          />
          <Input
            aria-label={t`Search`}
            placeholder={t`Search`}
            className="h-8 w-56 pl-7 max-md:w-full"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {rows.data ? (
          <span className="text-xs text-muted-foreground">
            {plural(rows.data.total, { one: "# row", other: "# rows" })}
          </span>
        ) : null}
        {asCards ? (
          <CardsOrder columns={columns} order={order} onOrder={setOrder} />
        ) : null}
        {asCards && more > 0 ? (
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={allFields}
            onClick={() => setAllFields((all) => !all)}
          >
            {t`Every field`}
          </Button>
        ) : null}
      </div>
      {/* The rows scroll in a region of their own, which takes the
          keyboard: cards hold nothing to focus, and scrolled only under
          a pointer. */}
      <div
        role="region"
        aria-label={t`Rows`}
        tabIndex={0} // NOSONAR: scrollable region takes the keyboard (cards hold nothing to focus)
        className="min-h-0 flex-1 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {asCards ? (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4 p-4">
            {list.map((row) => (
              <li
                key={String(row.id)}
                className="rounded-sm border border-border bg-card p-3"
              >
                {titleField ? (
                  // On a phone a card's name goes on to a second line
                  // before it is cut.
                  <p
                    className={cn(
                      "font-medium",
                      narrow ? "line-clamp-2 break-words" : "truncate",
                      formatClass(rowFormat(row, titleField.name)),
                    )}
                  >
                    <CellValueView
                      value={ownValue(row, titleField.name)}
                      error={rowError(row, titleField.name)}
                      column={titleField}
                      locale={locale}
                      people={NO_PEOPLE}
                      wrap={narrow}
                    />
                  </p>
                ) : null}
                <dl className="mt-2 flex flex-col gap-1">
                  {drawnFields(row, detailColumns).map(
                    ({ column, value, error }) => (
                      <div key={column.name}>
                        <dt className="text-micro text-muted-foreground">
                          {column.label}
                        </dt>
                        <dd
                          className={cn(
                            "flex min-w-0 text-xs",
                            formatClass(rowFormat(row, column.name)),
                          )}
                        >
                          <CellValueView
                            value={value}
                            error={error}
                            column={column}
                            locale={locale}
                            people={NO_PEOPLE}
                            inColumn={false}
                            unticked
                          />
                        </dd>
                      </div>
                    ),
                  )}
                </dl>
              </li>
            ))}
          </ul>
        ) : (
          <table className="w-max min-w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-muted">
              <tr>
                {columns.map((column) => (
                  <SortHeader
                    key={column.name}
                    label={column.label}
                    active={order?.column === column.name}
                    descending={
                      order?.column === column.name &&
                      order.direction === "desc"
                    }
                    align={column.kind === "number" ? "right" : "left"}
                    className="border-r border-b border-border px-3 py-2 text-left text-xs font-medium whitespace-nowrap"
                    onSort={() =>
                      setOrder((current) =>
                        current?.column === column.name
                          ? {
                              column: column.name,
                              direction:
                                current.direction === "asc" ? "desc" : "asc",
                            }
                          : { column: column.name, direction: "asc" },
                      )
                    }
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((row) => (
                <tr key={String(row.id)} className="hover:bg-muted/50">
                  {columns.map((column) => (
                    <td
                      key={column.name}
                      data-column={column.name}
                      className={cn(
                        "max-w-80 border-r border-b border-border px-3 py-1.5",
                        formatClass(rowFormat(row, column.name)),
                      )}
                    >
                      <div
                        className={cn(
                          "flex min-w-0",
                          column.kind === "number" && "justify-end",
                        )}
                      >
                        {rowHidden(row, column.name) ? (
                          <span className="text-xs text-muted-foreground">
                            {t`Hidden`}
                          </span>
                        ) : (
                          <CellValueView
                            value={ownValue(row, column.name)}
                            error={rowError(row, column.name)}
                            column={column}
                            locale={locale}
                            people={NO_PEOPLE}
                            search={debounced}
                          />
                        )}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows.isLoading ? (
          <Loading className="p-3">
            <SkeletonRows rows={8} columns={5} />
          </Loading>
        ) : null}
        {rows.isError && !rows.data ? (
          <LoadFailed error={rows.error} part />
        ) : null}
        {!rows.isLoading && !rows.isError && rows.data && list.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            {debounced
              ? t`No row matches this search.`
              : t`No rows in this view.`}
          </p>
        ) : null}
        {rows.data && list.length < rows.data.total ? (
          <div className="flex justify-center p-4">
            {limit >= 1000 ? (
              <p className="text-sm text-muted-foreground">
                {t`Only the first 1,000 rows are shown.`}
              </p>
            ) : (
              <Button
                variant="outline"
                aria-busy={rows.isPlaceholderData}
                onClick={() =>
                  setLimit((current) => Math.min(1000, current + 100))
                }
              >
                {t`Show more`}
              </Button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function PublicView({ token }: { token: string }) {
  const api = useTRPC();
  const share = useShareAccess(token);
  const opened = useQuery({
    ...api.share.open.queryOptions({ token, access: share.granted }),
    retry: false,
  });

  return (
    <ShareOpened
      opened={opened}
      share={share}
      unlock={() =>
        share.unlock((password) =>
          trpc.share.unlock.mutate({ token, password }),
        )
      }
    >
      {(data, access) => {
        const columns = data.columns as unknown as CatalogColumn[];
        const viewType = data.view.viewType;
        const config = data.view.config as {
          form?: FormConfig;
          titleColumn?: string;
          cardFields?: string[];
        };
        return (
          <main className="flex h-screen flex-col">
            <header className="flex items-center gap-2 border-b border-border bg-card px-4 py-3">
              <InstanceMark className="h-6 w-6" named />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">
                  {data.table.name}
                </p>
                <h1 className="truncate font-semibold">{data.view.name}</h1>
              </div>
              <AboutButton />
            </header>
            {viewType === "form" ? (
              <div className="flex-1 overflow-y-auto bg-muted/40 p-3 sm:p-6">
                <div className="mx-auto max-w-xl rounded-sm border border-border bg-card p-4 sm:p-6">
                  <h2 className="text-title font-semibold">
                    {config.form?.title || data.view.name}
                  </h2>
                  {config.form?.description ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {config.form.description}
                    </p>
                  ) : null}
                  {data.view.window === "open" ? (
                    <PublicForm
                      token={token}
                      access={access}
                      columns={columns}
                      form={config.form ?? {}}
                    />
                  ) : (
                    <FormClosed
                      window={data.view.window}
                      form={config.form ?? {}}
                    />
                  )}
                </div>
              </div>
            ) : (
              <PublicRows
                token={token}
                access={access}
                columns={columns}
                allowCopy={data.allowCopy}
                cards={viewType !== "grid"}
                titleColumn={config.titleColumn}
                cardFields={config.cardFields}
              />
            )}
          </main>
        );
      }}
    </ShareOpened>
  );
}
