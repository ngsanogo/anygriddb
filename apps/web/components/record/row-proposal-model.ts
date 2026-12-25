import { isProposalField, ownValue, rowHidden } from "@tableurdb/core";
import type { CatalogColumn, RowItem } from "../../lib/types";
import { editingOf, type Editing } from "../fields/field-editing";
import type { FormAnswer } from "../views/form-answers";

/** What the form of a proposal asks: every way of filling but a file's. */
const ASKED: ReadonlySet<Editing["by"]> = new Set([
  "typing",
  "date",
  "rating",
  "options",
  "checkbox",
  "people",
]);

/**
 * The fields of a row whose change may be proposed (ADR 0237): those a
 * form can ask, that its reader sees on this row. Whether they may write
 * them does not count: proposing is for who may not.
 */
export function proposalFields(
  columns: readonly CatalogColumn[],
  row: RowItem,
): CatalogColumn[] {
  return columns.filter(
    (column) =>
      !column.error &&
      isProposalField(column) &&
      ASKED.has(editingOf(column.fieldType).by) &&
      !rowHidden(row, column.name),
  );
}

/** An answer nobody gave: nothing typed, nothing picked, nothing ticked. */
const blank = (answer: FormAnswer | undefined): FormAnswer | null =>
  answer === undefined ||
  answer === "" ||
  answer === false ||
  (Array.isArray(answer) && answer.length === 0)
    ? null
    : answer;

/**
 * What a filled form proposes: each field whose answer is no longer the one
 * it opened on, as its field writes it, and null for one emptied. A field
 * left as it was proposes nothing.
 */
export function proposedValues(
  asked: readonly CatalogColumn[],
  opened: Readonly<Record<string, FormAnswer>>,
  answered: Readonly<Record<string, FormAnswer>>,
  written: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  return Object.fromEntries(
    asked.flatMap(({ name }) => {
      const before = blank(ownValue(opened, name));
      const after = blank(ownValue(answered, name));
      if (JSON.stringify(before) === JSON.stringify(after)) return [];
      return [
        [name, after === null ? null : (ownValue(written, name) ?? null)],
      ];
    }),
  );
}
