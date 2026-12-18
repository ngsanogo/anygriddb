import {
  AppError,
  checkFilter,
  describeColumns,
  type EngineCatalog,
  filterFault,
  type FilterGroup,
  filterInputSchema,
  filterKindNote,
} from "@anygriddb/core";

/**
 * The filter a request sends as JSON text, read and checked against the
 * table. Whoever writes one by hand, a person or an assistant, has only the
 * refusal to learn from: it says where the filter is wrong and what goes
 * there. A value the field cannot hold is refused, not left out: the read
 * would answer rows the filter was sent to keep out.
 */
export function readFilter(
  engine: EngineCatalog,
  raw: string | undefined,
  me: string | undefined,
): FilterGroup | undefined {
  if (!raw) return undefined;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AppError("invalid_filter", "not JSON");
  }
  const fault = filterFault(json);
  if (fault) throw new AppError("invalid_filter", fault);
  const filter = filterInputSchema.parse(json);
  try {
    checkFilter(engine, filter, "values", me);
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== "invalid_filter")
      throw error;
    const column = describeColumns(engine).find(
      (item) => item.name === error.detail,
    );
    if (!column || engine.access?.hidden(engine.table.id, column.name)) {
      throw error;
    }
    throw new AppError(
      "invalid_filter",
      `${column.name}: ${filterKindNote(column.kind)}`,
      { cause: error },
    );
  }
  return filter;
}
