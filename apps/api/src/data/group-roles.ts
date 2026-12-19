/** What a group's members hold through it: an instance's group, or a team. */
import type { Given } from "@anygriddb/core";
import type { Database } from "@anygriddb/db";
import type { AuditTx } from "./audit-context.js";
import { givenOf, MADE_COLUMNS } from "./made-roles.js";

/** A base a group reaches: its role there, or null by some tables only. */
export type GroupBaseRole = { baseId: string; role: Given | null };

/** The roles someone who joins the group now holds, one line a base. */
export async function rolesOfGroup(
  tx: AuditTx,
  groupId: string,
): Promise<GroupBaseRole[]> {
  const [roles, tables] = await Promise.all([
    tx
      .selectFrom("attributions as r")
      .leftJoin("madeRoles as m", "m.id", "r.madeRoleId")
      .select(["r.scopeId as baseId", "r.role", ...MADE_COLUMNS])
      .where("r.groupId", "=", groupId)
      .where("r.scope", "=", "base")
      .execute(),
    tx
      .selectFrom("attributions as r")
      .innerJoin("dataTables as t", "t.id", "r.scopeId")
      .select("t.baseId")
      .distinct()
      .where("r.groupId", "=", groupId)
      .where("r.scope", "=", "table")
      .execute(),
  ]);
  const onBases = roles.flatMap((row) => {
    const role = givenOf(row);
    return role && row.baseId ? [{ baseId: row.baseId, role }] : [];
  });
  const reached = new Set(onBases.map((row) => row.baseId));
  return [
    ...onBases,
    ...tables
      .filter((row) => !reached.has(row.baseId))
      .map((row) => ({ baseId: row.baseId, role: null })),
  ];
}

/**
 * Which of these groups may hold a role on the base: the instance's own,
 * and the teams of the base's workspace.
 */
export async function groupsOpenTo(
  db: Database,
  baseId: string,
  groupIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (groupIds.length === 0) return new Set();
  const rows = await db
    .selectFrom("groups as g")
    .select("g.id")
    .where("g.id", "in", [...new Set(groupIds)])
    .where((eb) =>
      eb.or([
        eb("g.workspaceId", "is", null),
        eb(
          "g.workspaceId",
          "=",
          eb.selectFrom("bases").select("workspaceId").where("id", "=", baseId),
        ),
      ]),
    )
    .execute();
  return new Set(rows.map((row) => row.id));
}
