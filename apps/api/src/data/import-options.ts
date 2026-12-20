import {
  ceilingOf,
  type ColumnDefinition,
  holdsUnwritableText,
  type ImportCommitInput,
  isFormulaGuarded,
  listItems,
  OPTION_COLORS,
  type SelectOption,
  unguarded,
  type WriteColumn,
} from "@anygriddb/core";
import type { ImportSource } from "./import-request.js";

const MAX_OPTIONS = ceilingOf("import.options_added");

function splitValues(text: string, multiple: boolean): string[] {
  const trimmed = text.trim();
  if (trimmed === "") return [];
  return multiple ? listItems(trimmed) : [trimmed];
}

/** How a select reads a cell that may carry a CSV export's guard. */
type Choosing = {
  options: readonly SelectOption[];
  multiple: boolean;
  /** The file is a CSV or TSV text (`ImportSource.guarded`). */
  guarded: boolean;
};

/**
 * A select's value without the apostrophe an export put before a formula
 * sign, unless only the cell as written names options. Where both do, a
 * CSV export guarded the one without it (`'=x` stands for `=x`, `''=x` for
 * `'=x`), and a workbook or JSON file, which nothing guards, means the cell
 * as it is.
 */
function unguardedChoice(raw: string, choosing: Choosing): string {
  const bare = unguarded(raw);
  if (bare === raw) return raw;
  const names = new Set(
    choosing.options.map((option) => option.name.toLowerCase()),
  );
  const named = (text: string) => {
    const items = choosing.multiple ? listItems(text) : [text.trim()];
    return (
      items.length > 0 && items.every((item) => names.has(item.toLowerCase()))
    );
  };
  if (choosing.guarded) return named(bare) || !named(raw) ? bare : raw;
  return named(raw) ? raw : bare;
}

/**
 * A cell as its field reads it. The apostrophe a CSV export puts before a
 * formula sign goes for a field that checks what it holds; in a text it
 * may be the text itself, and goes only when the import was told so.
 */
export function unguardedCell(
  column: WriteColumn,
  raw: string,
  stripText: boolean,
  guarded: boolean,
): string {
  if (!isFormulaGuarded(raw)) return raw;
  if (column.fieldType === "text" || column.fieldType === "long_text") {
    return stripText ? unguarded(raw) : raw;
  }
  return isSelect(column.fieldType)
    ? unguardedChoice(raw, {
        options: column.config.options ?? [],
        multiple: column.fieldType === "multi_select",
        guarded,
      })
    : unguarded(raw);
}

/**
 * Options to add so every value of a select column is known, found one
 * value at a time, with colours continuing after the existing ones. Names
 * compare without case, like the coercion does; past 200 options, the
 * rest is left out.
 */
export class OptionFinder {
  readonly added: SelectOption[] = [];
  private readonly known: Set<string>;

  constructor(
    private readonly existing: readonly SelectOption[],
    private readonly multiple: boolean,
  ) {
    this.known = new Set(existing.map((option) => option.name.toLowerCase()));
  }

  /**
   * A cell's text, split when the field holds many; a list's items whole.
   * `guarded`: the file may carry a CSV export's guard.
   */
  add(value: string | readonly string[], guarded = false): void {
    const names =
      typeof value !== "string" && this.multiple
        ? value.map((item) => item.trim()).filter((item) => item !== "")
        : splitValues(
            unguardedChoice(
              typeof value === "string" ? value : value.join(", "),
              { options: this.existing, multiple: this.multiple, guarded },
            ),
            this.multiple,
          );
    for (const name of names) {
      const clipped = name.slice(0, 80);
      // Its row is refused; an option holding it could not be saved.
      if (holdsUnwritableText(clipped)) continue;
      if (this.known.has(clipped.toLowerCase())) continue;
      if (this.existing.length + this.added.length >= MAX_OPTIONS) return;
      this.known.add(clipped.toLowerCase());
      this.added.push({
        name: clipped,
        color:
          OPTION_COLORS[
            (this.existing.length + this.added.length) % OPTION_COLORS.length
          ] ?? "gray",
      });
    }
  }
}

export function missingOptions(
  existing: readonly SelectOption[],
  values: Iterable<string>,
  multiple: boolean,
): SelectOption[] {
  const finder = new OptionFinder(existing, multiple);
  for (const value of values) finder.add(value);
  return finder.added;
}

export function isSelect(fieldType: string): boolean {
  return fieldType === "single_select" || fieldType === "multi_select";
}

/**
 * Column definitions for the mapped source columns to create. A select
 * takes the options found in the file, or one to start from: the import
 * adds the rest when it runs.
 */
export function newTableColumns(
  mapping: ImportCommitInput["mapping"],
  found: ReadonlyMap<number, readonly SelectOption[]> = new Map(),
): ColumnDefinition[] {
  return mapping.flatMap((entry) => {
    if (!entry.create) return [];
    const definition: ColumnDefinition = {
      label: entry.create.label,
      fieldType: entry.create.fieldType,
    };
    if (isSelect(entry.create.fieldType)) {
      const options = found.get(entry.source) ?? [];
      definition.config = {
        options:
          options.length > 0
            ? [...options]
            : [{ name: "Option", color: "gray" }],
      };
    }
    return [definition];
  });
}

/** Reads the file once for the options its select columns need. */
export async function findOptions(
  source: ImportSource,
  finders: ReadonlyMap<number, OptionFinder>,
): Promise<void> {
  if (finders.size === 0) return;
  for await (const batch of source.batches()) {
    for (const row of batch) {
      for (const [index, finder] of finders) {
        finder.add(
          row.lists?.[index] ?? row.cells[index] ?? "",
          source.guarded === true,
        );
      }
    }
  }
}
