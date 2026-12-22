import type { Permission } from "@tableurdb/core";

/** A role as its form holds it: `id` null for one not made yet. */
export type RoleDraft = {
  id: string | null;
  name: string;
  permissions: Permission[];
};

/** Whether a role's form holds something else than what it opened with. */
export function roleTyped(opened: RoleDraft, draft: RoleDraft): boolean {
  return (
    draft.name.trim() !== opened.name.trim() ||
    draft.permissions.length !== opened.permissions.length ||
    draft.permissions.some((item) => !opened.permissions.includes(item))
  );
}
