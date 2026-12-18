/**
 * Migration 0195: the bases of an instance are grouped into workspaces by
 * the earliest owner of each. No workspace takes a base's name; owners of
 * its bases own it, everyone else with a role on one of them is a member,
 * and a base only a group owns keeps a workspace that group's members own.
 */
import { migrateDb } from "@anygriddb/db";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";
import {
  MIGRATIONS,
  baseBeforeWorkspaces,
  catalogBefore,
} from "./catalog-before.test-helpers.js";

describe("bases grouped into workspaces on upgrade", () => {
  it("follow their earliest owner, under no name, with who held a role", async () => {
    const { db, pool, close } = await catalogBefore("0195");
    try {
      const { rows: people } = await sql<{ id: string; email: string }>`
        insert into users (email, display_name) values
          ('ada@example.org', 'Ada'), ('bob@example.org', 'Bob'),
          ('cy@example.org', 'Cy'), ('dan@example.org', 'Dan')
        returning id, email
      `.execute(db);
      const id = (email: string) =>
        people.find((person) => person.email === email)?.id ?? "";
      const [ada, bob, cy, dan] = [
        id("ada@example.org"),
        id("bob@example.org"),
        id("cy@example.org"),
        id("dan@example.org"),
      ];
      const plant = await baseBeforeWorkspaces(db, ada, "Plant");
      const lab = await baseBeforeWorkspaces(db, ada, "Lab");
      const bobs = await baseBeforeWorkspaces(db, bob, "Ledger");
      // Bob edits Ada's plant; Cy reads one of its tables and nothing else;
      // a base only a group owns, Dan in that group.
      const rota = await db.transaction().execute(async (tx) => {
        await sql`
          select set_config('anygrid.user_id', ${ada}, true),
            set_config('anygrid.source', 'test', true)
        `.execute(tx);
        const { rows: tables } = await sql<{ id: string }>`
          insert into data_tables (base_id, name, physical_name)
          values (${plant.id}, 'Readings', 'readings') returning id
        `.execute(tx);
        await sql`
          insert into attributions (user_id, role, scope, scope_id, given_by)
          values (${bob}, 'editor', 'base', ${plant.id}, ${ada}),
            (${cy}, 'viewer', 'table', ${tables[0]?.id ?? ""}, ${ada})
        `.execute(tx);
        const { rows: groups } = await sql<{ id: string }>`
          insert into groups (display_name) values ('Ops') returning id
        `.execute(tx);
        const ops = groups[0]?.id ?? "";
        await sql`
          insert into group_members (group_id, user_id) values (${ops}, ${dan})
        `.execute(tx);
        const { rows: bases } = await sql<{ id: string }>`
          insert into bases (name) values ('Rota') returning id
        `.execute(tx);
        const base = bases[0]?.id ?? "";
        await sql`
          insert into attributions (group_id, role, scope, scope_id, given_by)
          values (${ops}, 'owner', 'base', ${base}, ${ada})
        `.execute(tx);
        return base;
      });

      await migrateDb(pool, MIGRATIONS);

      const { rows: spaces } = await sql<{ id: string; name: string | null }>`
        select id, name from workspaces
      `.execute(db);
      expect(spaces).toHaveLength(3);
      expect(spaces.map((space) => space.name)).toEqual([null, null, null]);

      const { rows: placed } = await sql<{ id: string; workspaceId: string }>`
        select id, workspace_id as "workspaceId" from bases
      `.execute(db);
      const spaceOf = (base: string) =>
        placed.find((row) => row.id === base)?.workspaceId;
      expect(spaceOf(plant.id)).toBe(spaceOf(lab.id));
      expect(new Set([plant.id, bobs.id, rota].map(spaceOf)).size).toBe(3);

      const { rows: members } = await sql<{
        workspaceId: string;
        userId: string;
        role: string;
      }>`
        select workspace_id as "workspaceId", user_id as "userId", role
        from workspace_members
      `.execute(db);
      const of = (base: string) =>
        members
          .filter((member) => member.workspaceId === spaceOf(base))
          .map((member) => [member.userId, member.role])
          .sort();
      expect(of(plant.id)).toEqual(
        [
          [ada, "owner"],
          [bob, "member"],
        ].sort(),
      );
      expect(of(bobs.id)).toEqual([[bob, "owner"]]);
      expect(of(rota)).toEqual([[dan, "owner"]]);
    } finally {
      await close();
    }
  });
});
