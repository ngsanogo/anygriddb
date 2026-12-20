import { z } from "zod";

/**
 * What each of Administration's lists is sorted by. A list comes a page at a
 * time: the server orders all of it, where the page could only order what it
 * was given.
 */
export const ADMIN_LIST_SORTS = {
  sessions: ["account", "signedIn", "ends"],
  bases: [
    "name",
    "owners",
    "members",
    "tables",
    "rows",
    "files",
    "outbound",
    "activity",
  ],
  accesses: ["what", "reach", "author", "created", "state"],
  hooks: ["name", "table", "owner", "state", "where"],
  jobs: ["started", "person", "kind", "table", "status"],
  deliveries: ["date", "destination", "event", "attempts", "error"],
} as const;

export type AdminList = keyof typeof ADMIN_LIST_SORTS;

export type AdminListSort<List extends AdminList> = {
  key: (typeof ADMIN_LIST_SORTS)[List][number];
  dir: "asc" | "desc";
};

/** A list's column and its way, or nothing for the list's own order. */
export function adminListSortSchema<List extends AdminList>(list: List) {
  return z
    .object({
      key: z.enum(ADMIN_LIST_SORTS[list]),
      dir: z.enum(["asc", "desc"]),
    })
    .strict()
    .optional();
}
