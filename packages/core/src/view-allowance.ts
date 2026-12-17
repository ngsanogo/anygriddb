import { roleGrants, type Binding } from "./rbac";
import type { FilterGroup } from "./filter";

/**
 * The shared views a reader may open on a table.
 *
 * Null means every shared view: no attribution that lets them read rows
 * names a list, which is how a role on the base stays open. A list is the
 * union of the lists on the attributions that let them read, and only when
 * every one of those attributions names a list. Roles still add: one open
 * attribution keeps every view.
 */
export function viewAllowance(
  bindings: readonly Binding[],
  tableId: string,
  baseId: string,
): readonly string[] | null {
  const reading = bindings.filter(
    (binding) =>
      grantsRead(binding) &&
      ((binding.scope === "table" && binding.scopeId === tableId) ||
        (binding.scope === "base" && binding.scopeId === baseId)),
  );
  if (
    reading.length === 0 ||
    reading.some((binding) => binding.views == null)
  ) {
    return null;
  }
  return [...new Set(reading.flatMap((binding) => [...(binding.views ?? [])]))];
}

function grantsRead(binding: Pick<Binding, "role" | "entrusted">): boolean {
  return (
    roleGrants(binding.role, "rows.read") &&
    (binding.entrusted == null || binding.entrusted.includes("rows.read"))
  );
}

/**
 * Rows a personal view may still show when its reader is limited to some
 * shared views: any row one of those views shows. A shared view with no
 * filter shows every row, and so does this.
 */
export function widestViewFilter(
  filters: readonly (FilterGroup | undefined)[],
): FilterGroup | undefined {
  if (filters.some((filter) => !filter || filter.conditions.length === 0)) {
    return undefined;
  }
  const present = filters.filter(
    (filter): filter is FilterGroup => filter !== undefined,
  );
  if (present.length === 0) return undefined;
  if (present.length === 1) return present[0];
  return { conjunction: "or", conditions: present };
}

/**
 * Fields every one of these views hides. A view that hides nothing keeps
 * every field visible here too.
 */
export function hiddenByEveryView(
  views: readonly { hiddenFields?: readonly string[] | undefined }[],
): ReadonlySet<string> {
  if (views.length === 0) return new Set();
  let held: Set<string> | undefined;
  for (const view of views) {
    const hidden = new Set(view.hiddenFields ?? []);
    held = held
      ? new Set([...held].filter((name) => hidden.has(name)))
      : hidden;
  }
  return held ?? new Set();
}
