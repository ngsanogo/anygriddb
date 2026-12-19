/**
 * Migration 0196: a workspace marked deleted goes for good with its teams,
 * and one that holds a base all the same comes back with it.
 */
import { migrateDb } from "@anygriddb/db";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";
import { MIGRATIONS, catalogBefore } from "./catalog-before.test-helpers.js";

describe("workspaces marked deleted, on upgrade", () => {
  it("go, unless a base is in one", async () => {
    const { db, pool, close } = await catalogBefore("0196");
    try {
      await db.transaction().execute(async (tx) => {
        const { rows: people } = await sql<{ id: string }>`
          insert into users (email, display_name)
          values ('ada@example.org', 'Ada') returning id
        `.execute(tx);
        await sql`
          select set_config('anygrid.user_id', ${people[0]?.id ?? ""}, true),
            set_config('anygrid.source', 'test', true)
        `.execute(tx);
        const { rows: spaces } = await sql<{ id: string; name: string }>`
          insert into workspaces (name, deleted_at) values
            ('Kept', null), ('Gone', now()), ('Held', now())
          returning id, name
        `.execute(tx);
        const id = (name: string) =>
          spaces.find((space) => space.name === name)?.id ?? "";
        await sql`
          insert into bases (name, workspace_id) values ('Late', ${id("Held")})
        `.execute(tx);
        await sql`
          insert into groups (display_name, workspace_id) values
            ('Crew', ${id("Gone")}), ('Desk', ${id("Held")})
        `.execute(tx);
      });

      await migrateDb(pool, MIGRATIONS);

      const names = async (table: "workspaces" | "groups", column: string) =>
        (
          await sql<{ name: string }>`
            select ${sql.ref(column)} as name from ${sql.table(table)}
            order by 1
          `.execute(db)
        ).rows.map((row) => row.name);
      expect(await names("workspaces", "name")).toEqual(["Held", "Kept"]);
      expect(await names("groups", "display_name")).toEqual(["Desk"]);
    } finally {
      await close();
    }
  });
});
