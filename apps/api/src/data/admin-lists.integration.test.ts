/**
 * Administration's lists, ordered by the server: whatever the column and the
 * way, the pages follow each other as the whole list does, and the order is
 * that of what the page shows, what is empty last.
 */
import { randomBytes } from "node:crypto";
import type { AdminList, AdminListSort } from "@tableurdb/core";
import { ADMIN_LIST_SORTS } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listFailedDeliveries, listSessions } from "../admin-control.js";
import { createApiToken } from "../auth/tokens.js";
import { listAllJobs } from "../jobs.js";
import { createTestDatabase } from "../test-database.js";
import { listAccesses } from "./accesses.js";
import { withAudit } from "./audit-context.js";
import { loadEngine } from "./engine.js";
import { listBaseOverview, listInstanceHooks } from "./outbound.js";
import { insertBase, insertTable } from "./schema-ops.js";
import { insertRows } from "./rows.js";
import { createShare } from "./sharing.js";
import { createView } from "./views.js";

const suffix = randomBytes(6).toString("hex");
const hour = 3_600_000;

type Shown = string | number | boolean | null | undefined;
type Row = { id: string };

describe("Administration's lists, sorted whole", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    const created = await createTestDatabase("admin_lists");
    db = created.db;
    close = created.close;
    // Neither the names nor the times follow the order the rows were made in.
    const people = await db
      .insertInto("users")
      .values(
        ["mara", "Ada", "Zoe", "bob", "Chris"].map((displayName, index) => ({
          email: `p${index}-${suffix}@example.org`,
          displayName,
        })),
      )
      .returning("id")
      .execute();
    const person = (index: number) => people[index % people.length]?.id ?? "";
    for (let index = 0; index < 5; index += 1) {
      await db
        .insertInto("sessions")
        .values({
          userId: person(index),
          tokenHash: `session-${index}-${suffix}`,
          createdAt: new Date(Date.now() - ((index * 3) % 5) * hour),
          expiresAt: new Date(Date.now() + (((index * 2) % 5) + 1) * hour),
        })
        .execute();
      const baseId = (
        await insertBase(db, person(index), {
          name: ["Sales", "archive", "Parts", "Zoo", "budget"][index] ?? "",
        })
      ).id;
      // So many people more than its owner.
      const others = people
        .slice(0, (index * 3) % 5)
        .filter(({ id }) => id !== person(index));
      if (others.length > 0) {
        await withAudit(db, { userId: person(index) }, (tx) =>
          tx
            .insertInto("attributions")
            .values(
              others.map(({ id }) => ({
                userId: id,
                role: "viewer" as const,
                scope: "base" as const,
                scopeId: baseId,
              })),
            )
            .execute(),
        );
      }
      for (let made = 0; made < (index * 2) % 5; made += 1) {
        const table = await insertTable(db, person(index), {
          baseId,
          name: `Table ${(index * 7 + made * 3) % 10}`,
          columns: [{ name: "name", label: "Name", fieldType: "text" }],
        });
        await db
          .insertInto("attachments")
          .values({
            key: `files/${index}-${made}-${suffix}`,
            tableId: table.id,
            filename: "quote.pdf",
            mime: "application/pdf",
            size: String(((index + 3) % 5) * 1000 + made),
          })
          .execute();
        const { engine, rows } = await loadEngine(db, table.id, () => true);
        const { physicalName } =
          rows.tables.find(({ id }) => id === table.id) ?? {};
        if (!physicalName) throw new Error("no table");
        await insertRows(
          db,
          engine,
          {
            userId: person(index),
            tableId: table.id,
            physicalName,
            baseId,
            reason: null,
            source: "test",
          },
          Array.from({ length: index * 3 + made }, () => ({ name: "Row" })),
        );
        // The rows of a base are estimated, from what an analysis left.
        await created.owner.db.executeQuery(
          sql`analyze ${sql.table(physicalName)}`.compile(created.owner.db),
        );
        if (made < 2) {
          const view = await createView(db, engine, person(index), {
            tableId: table.id,
            name: `${made ? "open" : "Late"} ${index}`,
            viewType: "grid",
            ownerId: null,
          });
          await createShare(db, {
            viewId: view.id,
            createdBy: person(index + made),
            allowCopy: false,
          });
          if (made) await createApiToken(db, person(index), `Token ${index}`);
        }
        const webhook = await withAudit(db, { userId: person(index) }, (tx) =>
          tx
            .insertInto("webhooks")
            .values({
              tableId: table.id,
              createdBy: person(index + 1),
              kind: "http",
              name: made === 1 ? "" : `${made ? "to" : "From"} ${index}`,
              target: `https://h${(index * 3) % 5}.example.org/in?token=a${made}`,
              events: ["insert"],
              active: made !== 0,
              secretCiphertext: Buffer.alloc(16),
              secretNonce: Buffer.alloc(12),
            })
            .returning("id")
            .executeTakeFirstOrThrow(),
        );
        await withAudit(db, { userId: person(index) }, (tx) =>
          tx
            .insertInto("automations")
            .values({
              tableId: table.id,
              name: `${made ? "send" : "Notify"} ${index}`,
              enabled: made === 0,
              trigger: JSON.stringify({ type: "row_created" }),
              actions: JSON.stringify([]),
              createdBy: person(index + 2),
              lastRunAt: made ? new Date(Date.now() - index * hour) : null,
            })
            .execute(),
        );
        await db
          .insertInto("deliveries")
          .values({
            webhookId: webhook.id,
            event: made ? "insert" : "update",
            status: "failed",
            payload: { ref: "A-1" },
            attempts: (index * 3 + made) % 7,
            error: made === 1 ? null : `HTTP ${500 + made}`,
            createdAt: new Date(Date.now() - ((index * 3) % 5) * hour),
            finishedAt: new Date(),
          })
          .execute();
        await db
          .insertInto("jobs")
          .values({
            kind: made ? "import" : "export",
            userId: person(index + made),
            tableId: made === 1 ? null : table.id,
            status: made === 2 ? "failed" : "done",
            input: {},
            createdAt: new Date(Date.now() - ((index * 3) % 5) * hour),
          })
          .execute();
      }
    }
  });

  beforeAll(async () => {
    // What someone disabled made is suspended, and the rest is live.
    await db
      .updateTable("users")
      .set({ disabledAt: new Date() })
      .where("displayName", "=", "bob")
      .execute();
  });

  afterAll(async () => {
    await close?.();
  });

  /** Asks for every column, both ways, whole and by pages of three. */
  async function holds<List extends AdminList, Item extends Row>(
    list: List,
    read: (page: {
      limit: number;
      offset?: number;
      sort?: AdminListSort<List>;
    }) => Promise<Item[]>,
    shown: Record<AdminListSort<List>["key"], (item: NoInfer<Item>) => Shown>,
  ) {
    const own = (await read({ limit: 100 })).map((item) => item.id);
    expect(own.length).toBeGreaterThan(4);
    for (const key of ADMIN_LIST_SORTS[
      list
    ] as readonly AdminListSort<List>["key"][]) {
      const seen: Record<string, string> = {};
      for (const dir of ["asc", "desc"] as const) {
        const sort = { key, dir };
        const whole = await read({ limit: 100, sort });
        expect(whole.map((item) => item.id).sort()).toEqual([...own].sort());
        const pages: Item[] = [];
        for (let offset = 0; offset < own.length; offset += 3) {
          pages.push(...(await read({ limit: 3, offset, sort })));
        }
        expect(pages.map((item) => item.id)).toEqual(
          whole.map((item) => item.id),
        );
        const values = whole.map((item) => shown[key](item));
        const empty = (value: Shown) =>
          value === null || value === undefined || value === "";
        const full = values.filter((value) => !empty(value));
        // What is empty comes last, whichever way.
        expect([list, key, dir, values.slice(0, full.length)]).toEqual([
          list,
          key,
          dir,
          full,
        ]);
        const inOrder = [...full].sort((a, b) =>
          typeof a === "string" && typeof b === "string"
            ? a.toLowerCase() < b.toLowerCase()
              ? -1
              : Number(a.toLowerCase() > b.toLowerCase())
            : Number(a) - Number(b),
        );
        if (dir === "desc") inOrder.reverse();
        const plain = (value: Shown) =>
          typeof value === "string" ? value.toLowerCase() : value;
        expect([list, key, dir, full.map(plain)]).toEqual([
          list,
          key,
          dir,
          inOrder.map(plain),
        ]);
        seen[dir] = JSON.stringify(values);
      }
      // The data tells the two ways apart.
      expect([list, key, seen.asc === seen.desc]).toEqual([list, key, false]);
    }
  }

  it("orders the open sessions", async () => {
    await holds(
      "sessions",
      async (page) => (await listSessions(db, page)).sessions,
      {
        account: (item) => item.displayName,
        signedIn: (item) => item.createdAt,
        ends: (item) => item.expiresAt,
      },
    );
  });

  it("orders the bases by their name and by what they weigh", async () => {
    await holds(
      "bases",
      async (page) => (await listBaseOverview(db, page)).bases,
      {
        name: (item) => item.name,
        owners: (item) => item.owners.join(", "),
        members: (item) => item.members,
        tables: (item) => item.tables,
        rows: (item) => item.estimatedRows,
        files: (item) => item.fileBytes,
        outbound: (item) => item.outbound,
        activity: (item) => item.lastActivityAt,
      },
    );
  });

  it("orders what reaches the instance", async () => {
    await holds(
      "accesses",
      async (page) => (await listAccesses(db, page)).accesses,
      {
        what: (item) => item.kind,
        reach: (item) => item.view,
        author: (item) => item.author,
        created: (item) => item.createdAt,
        state: (item) => item.state,
      },
    );
  });

  it("orders webhooks and automations, each on its own", async () => {
    type Hook = Awaited<
      ReturnType<typeof listInstanceHooks>
    >["webhooks"][number];
    const shown = {
      name: (item: Hook) => item.name,
      table: (item: Hook) => item.table,
      owner: (item: Hook) => item.owner,
      state: (item: Hook) => item.on,
      where: (item: Hook) => item.host ?? item.lastRunAt,
    };
    const other = { limit: 100 };
    await holds<"hooks", Hook>(
      "hooks",
      async (page) =>
        (await listInstanceHooks(db, { webhooks: page, automations: other }))
          .webhooks,
      shown,
    );
    await holds<"hooks", Hook>(
      "hooks",
      async (page) =>
        (await listInstanceHooks(db, { webhooks: other, automations: page }))
          .automations,
      shown,
    );
  });

  it("orders the jobs and the deliveries that gave up", async () => {
    await holds("jobs", async (page) => (await listAllJobs(db, page)).jobs, {
      started: (item) => item.createdAt,
      person: (item) => item.userName,
      kind: (item) => item.kind,
      table: (item) => item.tableName,
      status: (item) => item.status,
    });
    await holds(
      "deliveries",
      async (page) => (await listFailedDeliveries(db, page)).deliveries,
      {
        date: (item) => item.createdAt,
        destination: (item) => item.name ?? item.host,
        event: (item) => item.event,
        attempts: (item) => item.attempts,
        error: (item) => item.error,
      },
    );
  });
});
