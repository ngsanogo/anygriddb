type Held = {
  workspaceId: string;
  workspaceName: string | null;
  workspaceRole: string | null;
};
type Group<T> = {
  id: string;
  name: string | null;
  /** Null for whoever a group or one table brings to a base of it alone. */
  role: string | null;
  bases: T[];
};

/**
 * Bases grouped by the workspace that holds them, in the order they come,
 * then the workspaces the person owns that hold none they may open: a new
 * one, or one whose bases have all left, is found again nowhere else.
 * A workspace's name is null until its owners give it one.
 */
export function workspaceGroups<T extends Held>(
  bases: readonly T[],
  workspaces: readonly { id: string; name: string | null; role: string }[] = [],
): Group<T>[] {
  const groups = new Map<string, Group<T>>();
  for (const base of bases) {
    const found = groups.get(base.workspaceId);
    if (found) found.bases.push(base);
    else {
      groups.set(base.workspaceId, {
        id: base.workspaceId,
        name: base.workspaceName,
        role: base.workspaceRole,
        bases: [base],
      });
    }
  }
  for (const { id, name, role } of workspaces) {
    if (role === "owner" && !groups.has(id)) {
      groups.set(id, { id, name, role, bases: [] });
    }
  }
  return [...groups.values()];
}
