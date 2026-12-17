/** Bases grouped by the workspace that holds them, in the order they come. */
export function workspaceGroups<
  T extends { workspaceId: string; workspaceName: string },
>(bases: readonly T[]): { id: string; name: string; bases: T[] }[] {
  const groups: { id: string; name: string; bases: T[] }[] = [];
  for (const base of bases) {
    const found = groups.find((group) => group.id === base.workspaceId);
    if (found) found.bases.push(base);
    else {
      groups.push({
        id: base.workspaceId,
        name: base.workspaceName,
        bases: [base],
      });
    }
  }
  return groups;
}
