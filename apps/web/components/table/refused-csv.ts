import { csvLine } from "@tableurdb/core";

/** The lines an import refused, as its job keeps them. */
export type RefusedFile = {
  headers: string[];
  lines: Array<{
    line: number;
    cells: string[];
    refusals: LineRefusal[];
  }>;
};

export type LineRefusal = { column: string; code?: string; detail?: string };

/**
 * A file to correct and import again: the columns of the one imported, the
 * lines it refused, and what is wrong with each, in its reader's words.
 */
export function refusedCsv(
  { headers, lines }: RefusedFile,
  title: string,
  problem: (refusal: LineRefusal) => string,
): string {
  // Corrected and refused again, the file holds the last time's column.
  const own = headers.at(-1) === title ? headers.slice(0, -1) : headers;
  return [
    csvLine([...own, title]),
    ...lines.map(({ cells, refusals }) =>
      csvLine([
        ...own.map((_, index) => cells[index] ?? ""),
        refusals
          .map((refusal) =>
            refusal.column === ""
              ? problem(refusal)
              : `${refusal.column}: ${problem(refusal)}`,
          )
          .join("\n"),
      ]),
    ),
  ].join("\n");
}
