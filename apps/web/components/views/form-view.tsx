import {
  type FilterGroup,
  type FilterKind,
  formWindowNeverOpens,
  heldConditionFields,
  misplacedConditionFields,
  visibleFormFields,
  withRequiredFormFields,
  ownValue,
} from "@anygriddb/core";
import {
  Button,
  Checkbox,
  cn,
  DatePicker,
  Dialog,
  DialogContent,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  Textarea,
} from "@anygriddb/ui";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Filter,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useMemo, useState, type ReactNode, type SubmitEvent } from "react";
import { useNarrowScreen } from "../../lib/narrow-screen";
import { formRedirectAfterSubmit, isRedirectAddress } from "./form-redirect";
import { readFormAnswers } from "./form-answers";
import {
  describedBy,
  FormField,
  formFieldIds,
  FormProblems,
  focusFormField,
  useAnswerProblemText,
} from "./form-field";
import { FormDate } from "./form-date";
import { FormFiles } from "./form-files";
import { sendFile, tableFileUrl, type SentFile } from "../../lib/send-file";
import {
  dateFieldLocale,
  editZone,
  fromDateValue,
  startingPoint,
  toDateValue,
} from "../../lib/dates";
import { readingIn } from "../../lib/cell-reading";
import { useLocale } from "../../lib/i18n";
import { useSession } from "../../lib/session";
import { useLeaveGuard } from "../shell/leave-guard";
import { countConditions, FilterBuilder } from "../table/filter-builder";
import { toast } from "sonner";
import type { CatalogColumn, Collaborator } from "../../lib/types";
import { optionsOf } from "../fields/cell-value";
import {
  booleanAppearance,
  singleSelectAppearance,
} from "../fields/field-appearance";
import { RatingControl } from "../fields/rating-control";
import { blankAnswer, editingOf, type Editing } from "../fields/field-editing";
import { isEditableColumn } from "../grid/grid-clipboard";
import { useTable } from "../table/table-context";
import { formPrefill } from "./form-prefill";
import type { ViewProps } from "./view-common";
import { useLingui } from "@lingui/react/macro";

type FormField = {
  column: string;
  label?: string;
  description?: string;
  required?: boolean;
  hidden?: boolean;
  /** Shown only when earlier answers match (`visibleFormFields`). */
  showIf?: FilterGroup;
};

/** The browser's time zone: conditions on relative dates read in it. */
export const FORM_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Each column's filter kind, as the form's conditions read it. */
export function formKinds(
  columns: readonly CatalogColumn[],
): Map<string, FilterKind> {
  return new Map(columns.map((column) => [column.name, column.kind]));
}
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

/** What a form asks: what a person types, picks, ticks, or sends. */
const ANSWERED: ReadonlySet<Editing["by"]> = new Set([
  "typing",
  "date",
  "rating",
  "options",
  "checkbox",
  "people",
  "files",
]);

const answers = (fieldType: string) => ANSWERED.has(editingOf(fieldType).by);

/**
 * One answer of a form. It is named by its label and described by its
 * description (`formFieldIds`), and says when it is required.
 */
export function FieldInput({
  column,
  value,
  onChange,
  people,
  peopleFailed = false,
  required = false,
  described = false,
  invalid = false,
  disabled = false,
}: {
  column: CatalogColumn;
  value: string | string[] | boolean;
  onChange: (value: string | string[] | boolean) => void;
  people: ReadonlyMap<string, Collaborator>;
  /** The people could not be read: the field says so, not an empty list. */
  peopleFailed?: boolean;
  required?: boolean;
  /** Whether a description is shown under the label. */
  described?: boolean;
  /** Whether what it holds is missing or refused, said under it. */
  invalid?: boolean;
  /** Shown, and not changed: a fieldset does not close a date or a rating. */
  disabled?: boolean;
}) {
  const { t } = useLingui();
  const ids = formFieldIds(column.name);
  const id = ids.id;
  const aria = {
    "aria-required": required || undefined,
    "aria-invalid": invalid || undefined,
    "aria-describedby": describedBy(column.name, described, invalid),
  };
  const editing = editingOf(column.fieldType);
  switch (editing.by) {
    case "typing":
      return editing.lines === "many" ? (
        <Textarea
          id={id}
          {...aria}
          value={String(value)}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className={editing.code ? "font-mono text-xs" : undefined}
          spellCheck={editing.code ? false : undefined}
        />
      ) : (
        <Input
          id={id}
          {...aria}
          type={editing.input}
          inputMode={editing.digits ? "decimal" : undefined}
          value={String(value)}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case "checkbox": {
      const appearance = booleanAppearance(column);
      if (appearance === "yes_no") {
        return (
          <Select
            id={id}
            {...aria}
            disabled={disabled}
            value={value === true ? "yes" : value === false ? "no" : ""}
            onChange={(event) => {
              const next = event.target.value;
              onChange(next === "yes" ? true : next === "no" ? false : "");
            }}
          >
            <option value="">—</option>
            <option value="yes">{t`Yes`}</option>
            <option value="no">{t`No`}</option>
          </Select>
        );
      }
      if (appearance === "switch") {
        const on = value === true;
        return (
          <button
            id={id}
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby={ids.label}
            aria-describedby={aria["aria-describedby"]}
            aria-required={required || undefined}
            disabled={disabled}
            className={cn(
              "contrast-edge inline-flex h-6 w-11 shrink-0 items-center rounded-full px-0.5 transition-colors",
              on ? "bg-primary" : "bg-muted",
            )}
            onClick={() => onChange(!on)}
          >
            <span
              className={cn(
                "h-5 w-5 rounded-full bg-card shadow-sm transition-transform",
                on
                  ? "translate-x-5"
                  : "translate-x-0 forced-colors:bg-[CanvasText]",
              )}
              aria-hidden
            />
          </button>
        );
      }
      return (
        <Checkbox
          id={id}
          aria-describedby={aria["aria-describedby"]}
          aria-invalid={aria["aria-invalid"]}
          checked={value === true}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
      );
    }
    case "options":
      if (editing.multiple) {
        const list = Array.isArray(value) ? value : [];
        return (
          <div
            id={id}
            role="group"
            aria-labelledby={ids.label}
            {...aria}
            className="flex flex-wrap gap-3"
          >
            {optionsOf(column).map((option) => (
              <label
                key={option.name}
                className="flex items-center gap-1.5 text-sm"
              >
                <Checkbox
                  checked={list.includes(option.name)}
                  disabled={disabled}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...list, option.name]
                        : list.filter((item) => item !== option.name),
                    )
                  }
                />
                {option.name}
              </label>
            ))}
          </div>
        );
      }
      if (singleSelectAppearance(column) === "radio") {
        return (
          <div
            id={id}
            role="radiogroup"
            aria-labelledby={ids.label}
            {...aria}
            className="flex flex-col gap-2"
          >
            {optionsOf(column).map((option) => (
              <label
                key={option.name}
                className="flex items-center gap-2 text-sm"
              >
                <input
                  type="radio"
                  name={id}
                  checked={value === option.name}
                  disabled={disabled}
                  className="accent-primary"
                  onChange={() => onChange(option.name)}
                />
                {option.name}
              </label>
            ))}
          </div>
        );
      }
      return (
        <Select
          id={id}
          {...aria}
          disabled={disabled}
          value={String(value)}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">—</option>
          {optionsOf(column).map((option) => (
            <option key={option.name}>{option.name}</option>
          ))}
        </Select>
      );
    case "rating": {
      const rating =
        value === "" || typeof value === "boolean" ? null : Number(value);
      return (
        <RatingControl
          id={id}
          column={column}
          value={Number.isFinite(rating) ? rating : null}
          interactive={!disabled}
          aria-labelledby={ids.label}
          aria-describedby={aria["aria-describedby"]}
          aria-required={required || undefined}
          onChange={(next) => onChange(next === null ? "" : String(next))}
        />
      );
    }
    case "people": {
      const multiple =
        (column.config as { multiple?: boolean }).multiple === true;
      const picked = Array.isArray(value)
        ? value
        : value
          ? [String(value)]
          : [];
      if (peopleFailed) {
        return (
          <p id={id} className="text-sm text-muted-foreground" {...aria}>
            {t`The people of this base could not be read.`}
          </p>
        );
      }
      if (multiple) {
        return (
          <div
            id={id}
            role="group"
            aria-labelledby={ids.label}
            {...aria}
            className="flex flex-col gap-2"
          >
            {[...people.values()].map((person) => {
              const checked = picked.includes(person.id);
              return (
                <label
                  key={person.id}
                  className="flex items-center gap-2 text-sm"
                >
                  <Checkbox
                    checked={checked}
                    disabled={disabled}
                    onChange={(event) =>
                      onChange(
                        event.target.checked
                          ? [...picked, person.id]
                          : picked.filter((item) => item !== person.id),
                      )
                    }
                  />
                  {person.displayName}
                </label>
              );
            })}
          </div>
        );
      }
      return (
        <Select
          id={id}
          {...aria}
          disabled={disabled}
          value={picked[0] ?? ""}
          onChange={(event) =>
            onChange(event.target.value ? [event.target.value] : [])
          }
        >
          <option value="">—</option>
          {[...people.values()].map((person) => (
            <option key={person.id} value={person.id}>
              {person.displayName}
            </option>
          ))}
        </Select>
      );
    }
    case "date":
      return (
        <FormDate
          id={id}
          labelId={ids.label}
          describedBy={aria["aria-describedby"]}
          required={required}
          invalid={invalid}
          disabled={disabled}
          column={column}
          value={typeof value === "string" ? value : ""}
          onChange={onChange}
        />
      );
    // Files are sent by `FormFiles`, rows linked by a new row's own
    // input; nobody gives the others a value.
    case "files":
    case "links":
    case "button":
    case "none":
      return null;
  }
}

export function FormView(props: ViewProps) {
  const { t } = useLingui();
  const table = useTable();
  const canDesign = props.canDesign === true;
  const form = (props.config.form ?? {}) as FormConfig;
  const candidates = props.allColumns.filter(
    (column) => isEditableColumn(column) && answers(column.fieldType),
  );
  // A field the table requires is on the form, required, unconditioned.
  const fields: FormField[] = withRequiredFormFields(
    form.fields,
    candidates.map((column) => column.name),
    candidates.filter((column) => column.required).map((column) => column.name),
  );
  // A link may fill fields of the form (`?prefill_<field>=`), and hide
  // the ones it fills (`?hide_<field>=true`); they are still sent.
  const [prefill] = useState(() =>
    formPrefill(
      window.location.search,
      fields.flatMap(
        (field) =>
          candidates.find((column) => column.name === field.column) ?? [],
      ),
    ),
  );
  const [values, setValues] = useState<
    Record<string, string | string[] | boolean>
  >(() => prefill.values);
  const session = useSession();
  const me = session.data?.id;
  const kinds = useMemo(() => formKinds(props.allColumns), [props.allColumns]);
  // Fields hidden by their condition are not shown, required, or sent.
  const visible = new Set(
    visibleFormFields(fields, values, {
      kinds,
      timeZone: FORM_TIME_ZONE,
      ...(me ? { me } : {}),
    }),
  );
  const shown = fields
    .filter((field) => visible.has(field.column))
    .flatMap((field) => {
      const column = candidates.find((item) => item.name === field.column);
      return column ? [{ field, column }] : [];
    });
  const misplaced = misplacedConditionFields(fields);
  const held = heldConditionFields(fields);
  // The files each attachment field sent, shown by name; the answer names
  // their keys (`values`).
  const [sent, setSent] = useState<Record<string, SentFile[]>>({});
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  // An answer begun and not sent: leaving the form asks first.
  const leave = useLeaveGuard(
    !done && JSON.stringify(values) !== JSON.stringify(prefill.values),
  );
  const [badRedirect, setBadRedirect] = useState(false);
  const patchForm = (next: Partial<FormConfig>) =>
    props.onPatch({ form: { ...form, ...next } });
  // On a phone the fields are set over the form, from a button above it.
  const narrow = useNarrowScreen();
  const [fieldsOpen, setFieldsOpen] = useState(false);

  // What is wrong with each answer, by its field, once the form was sent.
  const [problems, setProblems] = useState<Record<string, string>>({});
  const problemText = useAnswerProblemText();
  const answer = (name: string, value: string | string[] | boolean) => {
    setValues((current) => ({ ...current, [name]: value }));
    setProblems(({ [name]: _gone, ...rest }) => rest);
  };

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const read = readFormAnswers(
      shown.map(({ field, column }) => ({
        column,
        label: field.label || column.label,
        required: field.required === true,
      })),
      values,
      { reading: readingIn(table.locale), given: prefill.values },
    );
    // A field the link fills and hides is not drawn: it is said apart.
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
    if (hidden) toast.error(problemText(hidden));
    if (drawn[0]) focusFormField(drawn[0].column);
    if (read.problems.length > 0) return;
    const out = read.values;
    setBusy(true);
    try {
      const id = await props.onCreate(out);
      if (id) {
        leave.release();
        if (formRedirectAfterSubmit(form.redirectUrl)) return;
        leave.hold();
        setDone(true);
        setValues(prefill.values);
        setSent({});
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
      {leave.guard}
      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/40 p-6 max-md:p-3">
        {canDesign && narrow ? (
          <div className="mx-auto mb-3 flex max-w-xl justify-end">
            <Button
              size="sm"
              variant="outline"
              aria-haspopup="dialog"
              onClick={() => setFieldsOpen(true)}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden />
              {t`Form fields`}
            </Button>
          </div>
        ) : null}
        <div className="mx-auto max-w-xl rounded-sm border border-border bg-card p-6 max-md:p-4">
          {canDesign ? (
            <input
              aria-label={t`Form title`}
              className="w-full rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring bg-transparent text-title font-semibold"
              maxLength={200}
              defaultValue={form.title ?? ""}
              placeholder={t`Form title`}
              onBlur={(event) =>
                event.target.value !== (form.title ?? "") &&
                patchForm({ title: event.target.value || undefined })
              }
            />
          ) : (
            <h2 className="text-title font-semibold">{form.title}</h2>
          )}
          {canDesign ? (
            <textarea
              aria-label={t`Form description`}
              className="mt-2 w-full resize-none rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring bg-transparent text-sm text-muted-foreground"
              maxLength={4_000}
              defaultValue={form.description ?? ""}
              placeholder={t`Description (optional)`}
              onBlur={(event) =>
                event.target.value !== (form.description ?? "") &&
                patchForm({ description: event.target.value || undefined })
              }
            />
          ) : form.description ? (
            <p className="mt-2 text-sm text-muted-foreground">
              {form.description}
            </p>
          ) : null}
          {done ? (
            <div
              role="status"
              tabIndex={-1}
              ref={(node) => node?.focus()}
              className="mt-6 flex flex-col items-center gap-3 py-6 text-center"
            >
              <CheckCircle2 className="h-10 w-10 text-primary" aria-hidden />
              <p>
                {form.successMessage || t`Thank you, your response was saved.`}
              </p>
              {form.allowAnother !== false ? (
                <Button variant="outline" onClick={() => setDone(false)}>
                  {t`Submit another response`}
                </Button>
              ) : null}
            </div>
          ) : (
            <form
              className="mt-6 flex flex-col gap-4"
              noValidate
              onSubmit={submit}
            >
              {!props.canEdit ? (
                <p className="text-sm text-muted-foreground" role="status">
                  {t`Your role does not let you add a row from this form.`}
                </p>
              ) : null}
              <fieldset
                disabled={!props.canEdit}
                className="flex min-w-0 flex-col gap-4 border-0 p-0"
              >
                {shown
                  .filter(({ column }) => !prefill.hidden.has(column.name))
                  .map(({ field, column }) => (
                    <FormField
                      key={column.name}
                      name={column.name}
                      label={field.label || column.label}
                      description={field.description || column.description}
                      required={Boolean(field.required)}
                      labelClassName="text-sm text-foreground"
                      error={ownValue(problems, column.name)}
                    >
                      {column.fieldType === "attachment" ? (
                        <FormFiles
                          id={formFieldIds(column.name).id}
                          labelId={formFieldIds(column.name).label}
                          descriptionId={describedBy(
                            column.name,
                            Boolean(field.description || column.description),
                            Boolean(ownValue(problems, column.name)),
                          )}
                          required={field.required === true}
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
                            sendFile(tableFileUrl(table.table.id), file)
                          }
                        />
                      ) : (
                        <FieldInput
                          column={column}
                          required={field.required === true}
                          described={Boolean(
                            field.description || column.description,
                          )}
                          invalid={Boolean(ownValue(problems, column.name))}
                          disabled={!props.canEdit}
                          value={
                            ownValue(values, column.name) ??
                            blankAnswer(column.fieldType)
                          }
                          onChange={(value) => answer(column.name, value)}
                          people={table.people}
                          peopleFailed={table.peopleFailed}
                        />
                      )}
                    </FormField>
                  ))}
                <FormProblems count={Object.keys(problems).length} />
                <Button
                  type="submit"
                  disabled={busy || !props.canEdit}
                  className="self-start"
                >
                  {form.submitLabel || t`Submit`}
                </Button>
              </fieldset>
            </form>
          )}
        </div>
      </div>
      {canDesign ? (
        <FormFieldsPanel
          narrow={narrow}
          open={fieldsOpen}
          onOpenChange={setFieldsOpen}
        >
          <ul className="flex flex-col gap-2">
            {[
              ...fields.flatMap((item) => {
                const column = candidates.find(
                  (candidate) => candidate.name === item.column,
                );
                return column ? [column] : [];
              }),
              ...candidates.filter(
                (column) => !fields.some((item) => item.column === column.name),
              ),
            ].map((column) => {
              const field = fields.find((item) => item.column === column.name);
              const included = Boolean(field) && !field?.hidden;
              // The table requires it: the form cannot leave it out.
              const byTable = column.required;
              // A condition reads the fields placed before this one.
              const place = fields.findIndex(
                (item) => item.column === column.name,
              );
              const earlier = fields
                .slice(0, place < 0 ? fields.length : place)
                .filter((item) => !item.hidden)
                .flatMap((item) => {
                  const found = candidates.find(
                    (candidate) => candidate.name === item.column,
                  );
                  return found ? [found] : [];
                });
              const update = (next: Partial<FormField>) => {
                const base = fields.some((item) => item.column === column.name)
                  ? fields
                  : [...fields, { column: column.name, hidden: true }];
                patchForm({
                  fields: base.map((item) =>
                    item.column === column.name ? { ...item, ...next } : item,
                  ),
                });
              };
              const move = (delta: number) => {
                if (place < 0) return;
                const target = place + delta;
                if (target < 0 || target >= fields.length) return;
                const next = [...fields];
                const [item] = next.splice(place, 1);
                if (!item) return;
                next.splice(target, 0, item);
                patchForm({ fields: next });
              };
              return (
                <li
                  key={column.name}
                  className="flex flex-col gap-1 rounded-md border border-unseen px-0.5 py-0.5 text-sm hover:border-border"
                >
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={included}
                      disabled={byTable}
                      aria-label={t`Include ${{ field: column.label }}`}
                      onChange={(event) =>
                        update({ hidden: !event.target.checked })
                      }
                    />
                    <span className="min-w-0 flex-1 break-words">
                      {column.label}
                    </span>
                    {place >= 0 ? (
                      <span className="flex items-center">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6"
                          disabled={place === 0}
                          aria-label={t`Move ${{ field: column.label }} up`}
                          onClick={() => move(-1)}
                        >
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6"
                          disabled={place >= fields.length - 1}
                          aria-label={t`Move ${{ field: column.label }} down`}
                          onClick={() => move(1)}
                        >
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                      </span>
                    ) : null}
                  </div>
                  {included ? (
                    <div className="ml-6 flex flex-col gap-1">
                      <div className="flex min-h-6 items-center justify-between gap-2">
                        <label className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Checkbox
                            checked={field?.required === true}
                            disabled={byTable}
                            onChange={(event) =>
                              update({ required: event.target.checked })
                            }
                          />
                          {t`Required`}
                        </label>
                        {!byTable &&
                        (earlier.length > 0 || held.has(column.name)) ? (
                          <DisplayCondition
                            label={column.label}
                            showIf={field?.showIf}
                            columns={earlier}
                            people={table.people}
                            onChange={(showIf) => update({ showIf })}
                          />
                        ) : null}
                      </div>
                      <Input
                        aria-label={t`Label for ${{ field: column.label }}`}
                        className="h-7 text-xs"
                        maxLength={200}
                        defaultValue={field?.label ?? ""}
                        placeholder={column.label}
                        onBlur={(event) => {
                          const value = event.target.value.trim();
                          if (value === (field?.label ?? "")) return;
                          update({ label: value || undefined });
                        }}
                      />
                      <Textarea
                        aria-label={t`Description for ${{ field: column.label }}`}
                        className="min-h-12 text-xs"
                        maxLength={1_000}
                        defaultValue={field?.description ?? ""}
                        placeholder={t`Description (optional)`}
                        onBlur={(event) => {
                          const value = event.target.value.trim();
                          if (value === (field?.description ?? "")) return;
                          update({ description: value || undefined });
                        }}
                      />
                    </div>
                  ) : null}
                  {misplaced.has(column.name) ? (
                    <p className="w-full text-xs text-danger">
                      {t`Its condition reads a field placed after it: it is ignored.`}
                    </p>
                  ) : null}
                  {held.has(column.name) ? (
                    <p className="w-full text-xs text-danger">
                      {t`Its condition reads a field that was deleted: it is hidden until its condition is set again.`}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex flex-col gap-2">
            <Label htmlFor="form-submit-label">{t`Submit button label`}</Label>
            <Input
              id="form-submit-label"
              maxLength={60}
              defaultValue={form.submitLabel ?? ""}
              placeholder={t`Submit`}
              onBlur={(event) =>
                event.target.value !== (form.submitLabel ?? "") &&
                patchForm({ submitLabel: event.target.value || undefined })
              }
            />
            <Label htmlFor="form-success">{t`Message after submit`}</Label>
            <Textarea
              id="form-success"
              className="min-h-14"
              maxLength={1_000}
              defaultValue={form.successMessage ?? ""}
              onBlur={(event) =>
                event.target.value !== (form.successMessage ?? "") &&
                patchForm({ successMessage: event.target.value || undefined })
              }
            />
            <Label htmlFor="form-redirect">{t`Redirect after submit`}</Label>
            <Input
              id="form-redirect"
              type="url"
              inputMode="url"
              placeholder="https://"
              maxLength={2_000}
              aria-invalid={badRedirect}
              aria-describedby={badRedirect ? "form-redirect-bad" : undefined}
              defaultValue={form.redirectUrl ?? ""}
              onBlur={(event) => {
                // Kept in its field until it is one: sent as it is, the
                // server refuses it, and with it all that is set after.
                const address = event.target.value.trim();
                const bad = address !== "" && !isRedirectAddress(address);
                setBadRedirect(bad);
                if (!bad && address !== (form.redirectUrl ?? "")) {
                  patchForm({ redirectUrl: address || undefined });
                }
              }}
            />
            {badRedirect ? (
              <p id="form-redirect-bad" className="text-xs text-danger">
                {t`Give an address that starts with https://.`}
              </p>
            ) : null}
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={form.allowAnother !== false}
                onChange={(event) =>
                  patchForm({ allowAnother: event.target.checked })
                }
              />
              {t`Offer to submit another response`}
            </label>
            <p className="text-xs text-muted-foreground">
              {t`A link can fill fields: add ?prefill_field_name=value to its address, and &hide_field_name=true to hide a filled field.`}
            </p>
            <FormWindowSetting form={form} onPatch={patchForm} />
          </div>
        </FormFieldsPanel>
      ) : null}
    </div>
  );
}

/**
 * When a field of the form shows: set in a panel, and kept when it closes,
 * once, rather than at each letter of a value.
 */
function DisplayCondition(props: {
  label: string;
  showIf: FilterGroup | undefined;
  columns: readonly CatalogColumn[];
  people: ReadonlyMap<string, Collaborator>;
  onChange: (showIf: FilterGroup | undefined) => void;
}) {
  const { t } = useLingui();
  const [draft, setDraft] = useState<FilterGroup | null>(null);
  const count = countConditions(props.showIf);
  return (
    <Popover
      open={draft !== null}
      onOpenChange={(open) => {
        if (open) {
          setDraft(props.showIf ?? { conjunction: "and", conditions: [] });
          return;
        }
        setDraft(null);
        const next = draft && draft.conditions.length > 0 ? draft : undefined;
        if (JSON.stringify(next) !== JSON.stringify(props.showIf)) {
          props.onChange(next);
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant={count > 0 ? "outline" : "ghost"}
          className="h-6 w-6"
          aria-label={
            count > 0
              ? t`Display condition of ${{ field: props.label }}: ${{ count }}`
              : t`Show ${{ field: props.label }} on a condition`
          }
        >
          <Filter className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[36rem] max-w-[95vw]">
        <p className="mb-2 text-xs text-muted-foreground">
          {t`Show “${{ field: props.label }}” only when earlier answers match:`}
        </p>
        {draft ? (
          <FilterBuilder
            group={draft}
            columns={props.columns}
            people={props.people}
            onChange={setDraft}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/**
 * When the form's public link takes answers: from an instant, until
 * another, or both; empty, at any time. Set in the reader's own zone,
 * kept as instants. The people of the base are not held to it: they add
 * rows whenever they may.
 */
function FormWindowSetting({
  form,
  onPatch,
}: {
  form: FormConfig;
  onPatch: (next: Partial<FormConfig>) => void;
}) {
  const { t } = useLingui();
  const { locale } = useLocale();
  const zone = editZone({});
  const field = (key: "openFrom" | "openUntil", label: string) => (
    <div className="flex flex-col gap-1">
      <Label id={`form-${key}-label`}>{label}</Label>
      <div className="flex items-center gap-1">
        <DatePicker
          aria-labelledby={`form-${key}-label`}
          value={toDateValue(form[key], true, zone)}
          onChange={(next) =>
            onPatch({ [key]: fromDateValue(next, true) ?? undefined })
          }
          granularity="minute"
          hideTimeZone
          placeholderValue={startingPoint(zone)}
          locale={dateFieldLocale(locale)}
        />
        {form[key] ? (
          <Button
            size="icon"
            variant="ghost"
            aria-label={t`Clear: ${{ name: label }}`}
            onClick={() => onPatch({ [key]: undefined })}
          >
            <X className="h-4 w-4" aria-hidden />
          </Button>
        ) : null}
      </div>
    </div>
  );
  const inverted = formWindowNeverOpens(form);
  return (
    <>
      {field("openFrom", t`Its link takes answers from`)}
      {field("openUntil", t`Its link takes answers until`)}
      <p
        className={cn(
          "text-xs",
          inverted ? "text-danger" : "text-muted-foreground",
        )}
      >
        {inverted
          ? t`The form closes before it opens: its link takes no answer.`
          : t`Empty, the link takes answers at any time. The people of the base add rows whenever they may.`}
      </p>
    </>
  );
}

/**
 * Where a form's builder sets its fields and what it says once sent:
 * beside the form, or, on a phone, over the whole screen, opened from a
 * button above the form.
 */
function FormFieldsPanel(props: {
  narrow: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const { t } = useLingui();
  if (props.narrow) {
    return (
      <Dialog open={props.open} onOpenChange={props.onOpenChange}>
        <DialogContent title={t`Form fields`} fullOnPhone>
          {props.children}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <aside className="w-72 shrink-0 overflow-y-auto border-l border-border bg-card p-4">
      <h3 className="mb-2 text-sm font-semibold">{t`Form fields`}</h3>
      {props.children}
    </aside>
  );
}
