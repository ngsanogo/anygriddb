/**
 * What a field can do for a view beyond being shown. A field AnyGridDB
 * keeps in its own database beside the rows of a live client table
 * (ADR 0046) is read once the client's database has chosen and ordered
 * the rows of a page: it cannot order them, group them, stack them, or
 * choose them by a period. The server refuses each; a screen offers a
 * field only what it can do, and a link draws a board only by a field
 * that can.
 */

/** What these rules read of a field, as the catalog describes it. */
type RoleField = {
  name: string;
  fieldType: string;
  controlPlane?: boolean | undefined;
  noCompare?: boolean | undefined;
  noGroup?: boolean | undefined;
};

/** Rows can be sorted by the field. */
export function canSortBy(column: RoleField): boolean {
  return !column.controlPlane && !column.noCompare;
}

/**
 * Rows can be grouped by the field: files make no group, nor does what the
 * table's engine cannot compare, which the server says of the field.
 */
export function canGroupBy(column: RoleField): boolean {
  return (
    canSortBy(column) && column.fieldType !== "attachment" && !column.noGroup
  );
}

/**
 * A kanban can stack its cards by the field: a list of one option, or the
 * row's state, whose stacks are its circuit's states (ADR 0133).
 */
export function canStackBy(column: RoleField): boolean {
  return (
    (column.fieldType === "single_select" ||
      column.fieldType === "row_state") &&
    canGroupBy(column)
  );
}

/**
 * The field a kanban stacks its cards by: the one its view names while
 * rows can be grouped by it, else the table's first list that can stack.
 */
export function stackField<Field extends RoleField>(
  config: { stackColumn?: string | undefined },
  columns: readonly Field[],
): Field | undefined {
  const named = columns.find((column) => column.name === config.stackColumn);
  return named && canGroupBy(named) ? named : columns.find(canStackBy);
}
