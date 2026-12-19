import { roleGrants, type Binding } from "./rbac";
import { isFilterGroup, type FilterGroup } from "./filter";

/**
 * The shared views a reader may open on a table (ADR 0211).
 *
 * Null means every shared view: an attribution that lets them read rows
 * and names no list, which is how a role on the base stays open, or one
 * that lets them manage the table's members, whom no rule narrows. A list
 * is the union of the lists on the attributions that let them read, and
 * only when every one of those names a list: roles add.
 */
export function viewAllowance(
  bindings: readonly Binding[],
  tableId: string,
  baseId: string,
): readonly string[] | null {
  const reading = bindings.filter(
    (binding) =>
      grants(binding, "rows.read") &&
      ((binding.scope === "table" && binding.scopeId === tableId) ||
        (binding.scope === "base" && binding.scopeId === baseId)),
  );
  if (
    reading.length === 0 ||
    reading.some(
      (binding) => binding.views == null || grants(binding, "members.manage"),
    )
  ) {
    return null;
  }
  return [...new Set(reading.flatMap((binding) => [...(binding.views ?? [])]))];
}

function grants(
  binding: Pick<Binding, "role" | "entrusted">,
  permission: "rows.read" | "members.manage",
): boolean {
  return (
    roleGrants(binding.role, permission) &&
    (binding.entrusted == null || binding.entrusted.includes(permission))
  );
}

/**
 * What one shared view shows: its filter (null when it shows no row: one
 * that cannot be read, a form) and the fields it hides.
 */
export type ViewReach = {
  filter: FilterGroup | null | undefined;
  hiddenFields: readonly string[];
};

/**
 * The filter of a view as a rule: none once no condition is left in it,
 * as a page saves a filter emptied, where a rule without a condition
 * would keep no row. A condition still waiting for its value stays, and
 * keeps none (ADR 0215): left out, as the view's own page leaves it, the
 * view would open whole while someone types.
 */
export function ruleOfView(
  filter: FilterGroup | undefined,
): FilterGroup | undefined {
  if (!filter) return undefined;
  const conditions = filter.conditions.flatMap((node) => {
    const kept = isFilterGroup(node) ? ruleOfView(node) : node;
    return kept ? [kept] : [];
  });
  return conditions.length > 0 ? { ...filter, conditions } : undefined;
}

/** A filter no row passes. */
const NO_ROW: FilterGroup = { conjunction: "or", conditions: [] };

/**
 * An attribution limited to some shared views, as the rules read it: one
 * attribution per view, each reaching the rows its view shows among its
 * own and hiding the fields its view hides (ADR 0211). Rules add, so the
 * reader reaches a row through any view that shows it, and a field on the
 * rows of a view that shows it. A view whose filter cannot be read, or a
 * list with no view left, reaches no row. Without a list, unchanged.
 */
export function throughViews(
  binding: Binding,
  views: readonly ViewReach[],
): Binding[] {
  if (binding.views == null) return [binding];
  if (views.length === 0) return [{ ...binding, rows: NO_ROW }];
  return views.map((view) => {
    const filter = view.filter === null ? NO_ROW : view.filter;
    const rows =
      binding.rows && filter
        ? { conjunction: "and" as const, conditions: [binding.rows, filter] }
        : (binding.rows ?? filter ?? null);
    const hides = [
      ...new Set([...(binding.hides ?? []), ...view.hiddenFields]),
    ];
    return {
      ...binding,
      rows,
      ...(hides.length > 0 ? { hides } : {}),
    };
  });
}
