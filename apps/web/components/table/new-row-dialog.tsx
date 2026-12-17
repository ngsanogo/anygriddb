import { ownValue } from "@anygriddb/core";
import { readingIn } from "../../lib/cell-reading";
import { tableFileUrl, sendFile, type SentFile } from "../../lib/send-file";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  Spinner,
} from "@anygriddb/ui";
import { useLingui } from "@lingui/react/macro";
import { useState, type SubmitEvent } from "react";
import type { CatalogColumn } from "../../lib/types";
import { isComputedField, isLinkField } from "../fields/field-meta";
import { blankAnswer, editingOf, type Editing } from "../fields/field-editing";
import { readFormAnswers } from "../views/form-answers";
import {
  FormField,
  FormProblems,
  focusFormField,
  formFieldIds,
  useAnswerProblemText,
} from "../views/form-field";
import { FormFiles } from "../views/form-files";
import { LinkInput } from "../views/link-input";
import { FieldInput } from "../views/form-view";
import { useTable } from "./table-context";

type Draft = string | string[] | boolean;

/**
 * What the dialog asks before the row exists: what is typed or picked, a
 * person, a file, or a link. The server splits a link out of the values.
 */
const INPUTS: ReadonlySet<Editing["by"]> = new Set([
  "typing",
  "date",
  "rating",
  "options",
  "checkbox",
  "people",
  "files",
]);

/**
 * The fields a new row may fill, in grid order. A link is one of them:
 * its id is sent with the row, and the server writes it as a link.
 */
export function newRowFields(
  columns: readonly CatalogColumn[],
  _external: boolean,
) {
  return columns.filter(
    (column) =>
      column.insertable &&
      !column.error &&
      !isComputedField(column.fieldType) &&
      (INPUTS.has(editingOf(column.fieldType).by) ||
        isLinkField(column.fieldType)),
  );
}

/** What a card or a day already knows of the row, as the inputs hold it. */
function draftsOf(initial: Readonly<Record<string, unknown>>) {
  const drafts: Record<string, Draft> = {};
  for (const [name, value] of Object.entries(initial)) {
    if (
      typeof value === "string" ||
      typeof value === "boolean" ||
      (Array.isArray(value) && value.every((item) => typeof item === "string"))
    ) {
      drafts[name] = value;
    }
  }
  return drafts;
}

/**
 * A new row filled before it is sent: a client's database checks it as a
 * whole (a required value, a linked row), and a table of AnyGridDB's own
 * with a required field refuses an empty row. A row either would refuse
 * is never tried. What is refused is said in a message, and the values
 * stay for another try.
 */
export function NewRowDialog(props: {
  open: boolean;
  columns: readonly CatalogColumn[];
  /** A client's table, whose database decides what a new row needs. */
  external: boolean;
  /** Values a card or a day already gives the row. */
  initial?: Readonly<Record<string, unknown>>;
  onClose: () => void;
  onCreate: (values: Record<string, unknown>) => Promise<string | undefined>;
}) {
  const { t } = useLingui();
  const { people, locale, table } = useTable();
  const fields = newRowFields(props.columns, props.external);
  const [values, setValues] = useState<Record<string, Draft>>(() =>
    draftsOf(props.initial ?? {}),
  );
  const [files, setFiles] = useState<Record<string, SentFile[]>>({});
  const [busy, setBusy] = useState(false);

  // What is wrong with each answer, by its field, once the form was sent.
  const [problems, setProblems] = useState<Record<string, string>>({});
  const problemText = useAnswerProblemText();
  const answer = (name: string, value: Draft) => {
    setValues((current) => ({ ...current, [name]: value }));
    setProblems(({ [name]: _gone, ...rest }) => rest);
  };

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const read = readFormAnswers(
      fields.map((column) => ({
        column,
        label: column.label,
        required: column.required,
      })),
      values,
      {
        reading: readingIn(locale),
        // What the page gave the row is not in the reader's language.
        given: props.initial ?? {},
        oneRow: (column) => isLinkField(column.fieldType),
      },
    );
    setProblems(
      Object.fromEntries(
        read.problems.map((problem) => [problem.column, problemText(problem)]),
      ),
    );
    const first = read.problems[0];
    if (first) {
      focusFormField(first.column);
      return;
    }
    const out = read.values;
    setBusy(true);
    try {
      const id = await props.onCreate(out);
      if (id) {
        // The row appears in the grid: that is the confirmation.
        setValues({});
        props.onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogContent
        fullOnPhone
        title={t`New row`}
        description={
          props.external
            ? t`The row is added in the client's database, which checks the values. A field left empty takes the database's default.`
            : t`Fields marked with an asterisk need a value before the row is added.`
        }
      >
        <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
          {fields.map((column) => (
            <FormField
              key={column.name}
              name={column.name}
              label={column.label}
              required={column.required}
              error={ownValue(problems, column.name)}
            >
              {isLinkField(column.fieldType) ? (
                <LinkInput
                  column={column}
                  value={String(ownValue(values, column.name) ?? "")}
                  onChange={(id) => answer(column.name, id)}
                />
              ) : column.fieldType === "attachment" ? (
                <FormFiles
                  id={formFieldIds(column.name).id}
                  labelId={formFieldIds(column.name).label}
                  required={column.required}
                  files={files[column.name] ?? []}
                  onChange={(next) => {
                    setFiles((current) => ({
                      ...current,
                      [column.name]: next,
                    }));
                    answer(
                      column.name,
                      next.map((file) => file.key),
                    );
                  }}
                  send={(file) => sendFile(tableFileUrl(table.id), file)}
                />
              ) : (
                <FieldInput
                  column={column}
                  required={column.required}
                  invalid={Boolean(ownValue(problems, column.name))}
                  value={
                    ownValue(values, column.name) ??
                    blankAnswer(column.fieldType)
                  }
                  onChange={(value) => answer(column.name, value)}
                  people={people}
                />
              )}
            </FormField>
          ))}
          <FormProblems count={Object.keys(problems).length} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={props.onClose}>
              {t`Cancel`}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Spinner /> : null}
              {t`Add the row`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
