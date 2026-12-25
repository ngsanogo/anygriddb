import {
  isComputedType,
  isRelationType,
  isSystemType,
  WRITABLE_TYPES,
} from "@tableurdb/core";
import type { CatalogColumn } from "../../lib/types";

/** Where one column of a file goes. */
export type Choice = {
  /** "" ignores the source column, "new" creates a field, else a column name. */
  target: string;
  label: string;
  fieldType: string;
};

/** The fields of a table an import writes: the list its columns choose from. */
export function writableColumns(
  columns: readonly CatalogColumn[],
  external: boolean,
): CatalogColumn[] {
  return columns.filter(
    (column) =>
      (WRITABLE_TYPES as readonly string[]).includes(column.fieldType) ||
      // A client's table: its foreign keys import as the key they hold.
      (external &&
        column.fieldType === "relation_one_to_many" &&
        column.insertable),
  );
}

/** The field a file's column is named after, by its label or its name. */
function namedAfter(
  header: string,
  columns: readonly CatalogColumn[],
): CatalogColumn | undefined {
  const folded = header.trim().toLowerCase();
  return columns.find(
    (column) =>
      column.label.toLowerCase() === folded ||
      column.name.toLowerCase() === folded,
  );
}

/**
 * Where each column goes before anyone chooses. Into a table, the field of
 * its name when an import can write it: a formula, a link, or a file of the
 * table's own export is left out, for the rest to be read.
 */
export function initialChoices(
  preview: {
    headers: readonly string[];
    inferred: ReadonlyArray<{ fieldType: string }>;
  },
  into: readonly CatalogColumn[] | null,
): Choice[] {
  return preview.headers.map((label, index) => {
    const fieldType = preview.inferred[index]?.fieldType ?? "text";
    if (!into) return { target: "new", label, fieldType };
    const match = namedAfter(label, into);
    return {
      target: match && match.fieldType !== "attachment" ? match.name : "",
      label,
      fieldType,
    };
  });
}

/**
 * The column an import into a table starts matched on: a calendar's last,
 * which names each of its events, when it goes to a field. A calendar read
 * again then updates its rows, where it added every one of them a second
 * time. Any other file adds its rows until its importer says which column
 * finds them.
 */
export function initialKey(
  preview: { format: string; headers: readonly string[] },
  choices: readonly Choice[],
): string {
  if (preview.format !== "ics") return "";
  const last = preview.headers.length - 1;
  const target = choices[last]?.target ?? "";
  return target !== "" && target !== "new" ? String(last) : "";
}

/**
 * Why a column named after a field of the table is left out: its values are
 * calculated, they are links or files, which a file of values cannot give.
 */
export function leftOut(
  header: string,
  columns: readonly CatalogColumn[],
): "calculated" | "link" | "file" | undefined {
  const type = namedAfter(header, columns)?.fieldType;
  if (!type) return undefined;
  if (type === "attachment") return "file";
  if (isRelationType(type)) return "link";
  return isComputedType(type) || isSystemType(type) ? "calculated" : undefined;
}
