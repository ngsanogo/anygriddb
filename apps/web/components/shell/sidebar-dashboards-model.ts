/**
 * Whether the sidebar draws a base's line of dashboards. Only under the
 * base the page shows, whose list it reads: thirty bases unfolded would
 * otherwise carry thirty lines that open empty lists. There, it draws the
 * line when the base has a dashboard to open, or when the reader may make
 * one.
 */
export function showsDashboards(base: {
  current: boolean;
  manage: boolean;
  count: number;
}): boolean {
  return base.current && (base.manage || base.count > 0);
}

/**
 * Whether the navigation's tree still waits, on its first drawing: for the
 * catalog, then for the dashboards of the page's base, whose names come
 * under it and pushed its tables down when they came apart.
 */
export function treeWaits(read: {
  catalog: boolean;
  baseShown: boolean;
  names: boolean;
}): boolean {
  return !read.catalog || (read.baseShown && !read.names);
}
