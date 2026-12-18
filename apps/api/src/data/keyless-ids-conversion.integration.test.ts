/**
 * Migration 0193: a row of a client's view without a key is named by its
 * content keyed by a secret of its source's. What named such a row before
 * follows it to its new id; what names a row of a table with a key stays.
 */
import { createHash } from "node:crypto";
import { migrateDb } from "@anygriddb/db";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";
import { withAudit } from "./audit-context.js";
import {
  MIGRATIONS,
  baseBeforeWorkspaces,
  catalogBefore,
} from "./catalog-before.test-helpers.js";
import { insertBase } from "./schema-ops.js";

const md5 = (text: string) => createHash("md5").update(text).digest("hex");
const asUuid = (hex: string) =>
  `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;

describe("the ids of a client's view without a key", () => {
  it("are keyed by their source's secret, and what named a row follows it", async () => {
    const { db, pool, close } = await catalogBefore("0192");
    try {
      const { rows: people } = await sql<{ id: string }>`
        insert into users (email, display_name)
        values ('ada@example.org', 'Ada') returning id
      `.execute(db);
      const ada = people[0]?.id ?? "";
      const base = await baseBeforeWorkspaces(db, ada, "Plant");
      const { keyless, keyed } = await withAudit(
        db,
        { userId: ada },
        async (tx) => {
          const { rows: sources } = await sql<{ id: string }>`
            insert into sources (name, engine, host, port, database, username,
              password_ciphertext, password_nonce)
            values ('Plant', 'postgres', 'db.example.test', 5432, 'plant',
              'reader', '\\x00'::bytea, '\\x00'::bytea)
            returning id
          `.execute(tx);
          const source = sources[0]?.id ?? "";
          const table = async (name: string, key: readonly string[]) =>
            (
              await sql<{ id: string }>`
                insert into data_tables (base_id, name, physical_name, storage,
                  source_id, external_schema, external_name, external_key)
                values (${base.id}, ${name}, ${name}, 'external', ${source},
                  'public', ${name}, ${JSON.stringify(key)}::jsonb)
                returning id
              `.execute(tx)
            ).rows[0]?.id ?? "";
          return {
            keyless: await table("readings", []),
            keyed: await table("orders", ["id"]),
          };
        },
      );
      // The id a row of the view had, and a key of the other table that
      // looks like one: only the view's moves.
      const before = md5('{"site":"north","value":3}');
      const lookalike = md5("order");
      const named = [
        [keyless, before],
        [keyed, lookalike],
      ] as const;
      for (const [table, row] of named) {
        await sql`
          insert into comments (table_id, row_id, author_id, body)
          values (${table}, ${row}, ${ada}, 'Checked')
        `.execute(db);
        await sql`
          insert into notifications (user_id, kind, table_id, row_id)
          values (${ada}, 'mention', ${table}, ${row})
        `.execute(db);
        await sql`
          insert into notification_digest_items (user_id, event, period,
            table_id, row_id)
          values (${ada}, 'mention', 'daily', ${table}, ${row}::uuid)
        `.execute(db);
        const { rows: automations } = await withAudit(
          db,
          { userId: ada, tableId: table },
          (tx) =>
            sql<{ id: string }>`
            insert into automations (table_id, name, trigger, actions)
            values (${table}, 'Watch', '{"type":"enters_filter"}'::jsonb,
              '[]'::jsonb)
            returning id
          `.execute(tx),
        );
        await sql`
          insert into automation_matches (automation_id, row_id)
          values (${automations[0]?.id ?? ""}, ${row})
        `.execute(db);
        await sql`
          insert into automation_runs (automation_id, status, trigger, row_id)
          values (${automations[0]?.id ?? ""}, 'success', 'enters_filter',
            ${row})
        `.execute(db);
        const { rows: hooks } = await withAudit(
          db,
          { userId: ada, tableId: table },
          (tx) =>
            sql<{ id: string }>`
            insert into webhooks (table_id, kind, target, events,
              secret_ciphertext, secret_nonce)
            values (${table}, 'http', 'https://hooks.example.com/in',
              '["insert"]'::jsonb, 'sealed'::bytea, 'nonce'::bytea)
            returning id
          `.execute(tx),
        );
        await sql`
          insert into deliveries (webhook_id, event, row_id, payload)
          values (${hooks[0]?.id ?? ""}, 'insert', ${row}, '{}'::jsonb)
        `.execute(db);
        await withAudit(db, { userId: ada, tableId: table }, (tx) =>
          sql`
            insert into external_syncs (table_id, columns, watermark)
            values (${table}, '[{"name":"site","type":"text"}]'::jsonb, 'w')
          `.execute(tx),
        );
      }

      await migrateDb(pool, MIGRATIONS);

      // The secret made for the source, and the id the old one moves to,
      // both read in PostgreSQL: the test never holds the secret.
      const { rows: sources } = await sql<{ made: boolean; after: string }>`
        select content_secret ~ '^[0-9a-f]{32}$' as made,
               md5(content_secret || ${before}) as after
          from sources
      `.execute(db);
      expect(sources[0]?.made).toBe(true);
      const after = sources[0]?.after ?? "";
      expect(after).toMatch(/^[0-9a-f]{32}$/);
      expect(after).not.toBe(before);
      const rowsOf = async (from: string, table: string) =>
        (
          await sql<{ row: string }>`
            select row_id::text as row from ${sql.table(from)}
             where table_id = ${table}
          `.execute(db)
        ).rows.map(({ row }) => row);
      for (const from of ["comments", "notifications"]) {
        expect(await rowsOf(from, keyless), from).toEqual([after]);
        expect(await rowsOf(from, keyed), from).toEqual([lookalike]);
      }
      // Kept as a uuid before 0192, with its hyphens since.
      expect(await rowsOf("notification_digest_items", keyless)).toEqual([
        after,
      ]);
      expect(await rowsOf("notification_digest_items", keyed)).toEqual([
        asUuid(lookalike),
      ]);
      const { rows: matches } = await sql<{ table: string; row: string }>`
        select a.table_id as "table", m.row_id as "row"
          from automation_matches m join automations a on a.id = m.automation_id
      `.execute(db);
      expect(
        Object.fromEntries(matches.map(({ table, row }) => [table, row])),
      ).toEqual({ [keyless]: after, [keyed]: lookalike });
      // What an automation did, and what a webhook sent, name it too.
      const { rows: history } = await sql<{
        from: string;
        table: string;
        row: string;
      }>`
        select 'runs' as "from", a.table_id as "table", r.row_id as "row"
          from automation_runs r join automations a on a.id = r.automation_id
        union all
        select 'deliveries', w.table_id, d.row_id
          from deliveries d join webhooks w on w.id = d.webhook_id
      `.execute(db);
      expect(
        Object.fromEntries(
          history.map(({ from, table, row }) => [`${from} ${table}`, row]),
        ),
      ).toEqual({
        [`runs ${keyless}`]: after,
        [`runs ${keyed}`]: lookalike,
        [`deliveries ${keyless}`]: after,
        [`deliveries ${keyed}`]: lookalike,
      });
      // The copy of the view is made again; the other one stays.
      const { rows: syncs } = await sql<{
        table: string;
        columns: unknown;
        watermark: string | null;
      }>`
        select table_id as "table", columns, watermark from external_syncs
      `.execute(db);
      expect(
        Object.fromEntries(
          syncs.map(({ table, columns, watermark }) => [
            table,
            [columns === null, watermark],
          ]),
        ),
      ).toEqual({ [keyless]: [true, null], [keyed]: [false, "w"] });
      // The change trail holds no secret, before or after a change.
      await withAudit(db, { userId: ada }, (tx) =>
        sql`update sources set name = 'Plant again'`.execute(tx),
      );
      const { rows: trail } = await sql<{ count: string }>`
        select count(*) as count from audit_events
         where catalog_table = 'sources'
           and (old_value ? 'content_secret' or new_value ? 'content_secret')
      `.execute(db);
      expect(trail[0]?.count).toBe("0");
      const { rows: changes } = await sql<{ count: string }>`
        select count(*) as count from audit_events
         where catalog_table = 'sources' and old_value is not null
      `.execute(db);
      expect(changes[0]?.count).toBe("1");
    } finally {
      await close();
    }
  });
});
