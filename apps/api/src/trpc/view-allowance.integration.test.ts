/**
 * A member limited to some shared views (ADR 0211): every way in reads and
 * writes only what those views show, and the views themselves are not
 * theirs to change.
 */
import { randomBytes } from "node:crypto";
import cookie from "@fastify/cookie";
import type { Database } from "@anygriddb/db";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { keyRing } from "../auth/key-ring.js";
import { createApiToken } from "../auth/tokens.js";
import { withAudit } from "../data/audit-context.js";
import { setTableAcl } from "../data/acl.js";
import { splitBaseRole, grantMember } from "../data/members.js";
import { insertBase, insertTable } from "../data/schema-ops.js";
import { recordingBus } from "../realtime/recording-bus.test-helpers.js";
import { registerRestApi } from "../rest-api.js";
import { writeSettings } from "../settings.js";
import { createTestDatabase } from "../test-database.js";
import { errorCode, plainBrowsers } from "./caller.test-helpers.js";

const suffix = randomBytes(6).toString("hex");

describe("a member limited to some views", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let rest: FastifyInstance | undefined;
  const browsers = plainBrowsers(() => db);
  const page = browsers();
  let owner = "";
  let nina = "";
  let ownerToken = "";
  let ninaToken = "";
  let baseId = "";
  let tableId = "";
  let northId = "";
  let adaId = "";
  let bobId = "";

  const as = (token: string) => page.call({ authorization: `Bearer ${token}` });
  const names = (rows: ReadonlyArray<Record<string, unknown>>) =>
    rows.map((row) => row.name).sort();

  beforeAll(async () => {
    const created = await createTestDatabase("view_allowance");
    db = created.db;
    close = created.close;
    owner = (
      await db
        .insertInto("users")
        .values({ email: `owner-${suffix}@example.org`, displayName: "Owner" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    nina = (
      await db
        .insertInto("users")
        .values({ email: `nina-${suffix}@example.org`, displayName: "Nina" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    ownerToken = (await createApiToken(db, owner, "owner", { days: 1 })).token;
    ninaToken = (await createApiToken(db, nina, "nina", { days: 1 })).token;
    await writeSettings(db, owner, { mfaScope: "admins" });
    baseId = (await insertBase(db, owner, { name: "Ward" })).id;
    tableId = (
      await insertTable(db, owner, {
        baseId,
        name: "Patients",
        columns: [
          { name: "name", label: "Name", fieldType: "text" },
          { name: "team", label: "Team", fieldType: "text" },
          { name: "diagnosis", label: "Diagnosis", fieldType: "text" },
        ],
      })
    ).id;
    await grantMember(db, owner, {
      baseId,
      email: `nina-${suffix}@example.org`,
      role: "editor",
    });
    await splitBaseRole(db, owner, { baseId, userId: nina });
    northId = await withAudit(
      db,
      { userId: owner, tableId, source: "web" },
      async (tx) =>
        (
          await tx
            .insertInto("views")
            .values({
              tableId,
              name: "North",
              viewType: "grid",
              position: 1,
              ownerId: null,
              config: {
                filter: {
                  conjunction: "and",
                  conditions: [{ column: "team", op: "is", value: "North" }],
                },
                hiddenFields: ["diagnosis"],
              },
            })
            .returning("id")
            .executeTakeFirstOrThrow()
        ).id,
    );
    await setTableAcl(db, owner, {
      tableId,
      userId: nina,
      rowFilter: null,
      columns: [],
      viewIds: [northId],
    });
    const made = await as(ownerToken).rows.insertMany({
      tableId,
      rows: [
        { name: "Ada", team: "North", diagnosis: "a" },
        { name: "Bob", team: "South", diagnosis: "b" },
      ],
    });
    [adaId = "", bobId = ""] = made.ids;
    rest = Fastify();
    await rest.register(cookie);
    registerRestApi(rest, {
      db,
      bus: recordingBus().bus,
      publicUrl: "https://grid.example.org",
      keys: keyRing(randomBytes(32)),
    });
    await rest.ready();
  });

  afterAll(async () => {
    await rest?.close();
    await close?.();
  });

  it("reads what the view shows, whichever view or none is named", async () => {
    const all = await as(ownerToken).rows.read({ tableId, limit: 100 });
    expect(names(all.rows)).toEqual(["Ada", "Bob"]);
    expect(all.rows[0]).toHaveProperty("diagnosis");

    const open = await as(ninaToken).rows.read({ tableId, limit: 100 });
    expect(names(open.rows)).toEqual(["Ada"]);
    expect(open.rows[0]).not.toHaveProperty("diagnosis");

    const grid = await as(ownerToken).catalog.views({ tableId });
    const other = grid.views.find((view) => view.name !== "North");
    expect(other).toBeDefined();
    const listed = await as(ninaToken).catalog.views({ tableId });
    expect(listed.views.map((view) => view.name)).toEqual(["North"]);
    for (const asked of [
      { viewId: other?.id },
      { viewId: northId, ignoreViewFilter: true },
    ]) {
      const read = await as(ninaToken).rows.read({
        tableId,
        limit: 100,
        ...asked,
      });
      expect(names(read.rows)).toEqual(["Ada"]);
    }
  });

  it("finds no other row by its id, in the app or by the API", async () => {
    const got = await as(ninaToken).rows.get({
      tableId,
      rowIds: [adaId, bobId],
    });
    expect(names(got.rows)).toEqual(["Ada"]);
    expect(got.rows[0]).not.toHaveProperty("diagnosis");

    const headers = { authorization: `Bearer ${ninaToken}` };
    const bob = await rest?.inject({
      method: "GET",
      url: `/api/v1/tables/${tableId}/records/${bobId}`,
      headers,
    });
    expect(bob?.statusCode).toBe(404);
    const ada = await rest?.inject({
      method: "GET",
      url: `/api/v1/tables/${tableId}/records/${adaId}`,
      headers,
    });
    expect(ada?.statusCode).toBe(200);
    const shown = ada?.json<{ fields: Record<string, unknown> }>().fields ?? {};
    expect(Object.keys(shown).map((key) => key.toLowerCase())).not.toContain(
      "diagnosis",
    );
    const list = await rest?.inject({
      method: "GET",
      url: `/api/v1/tables/${tableId}/records`,
      headers,
    });
    expect(
      list
        ?.json<{ records: { id: string }[] }>()
        .records.map((record) => record.id),
    ).toEqual([adaId]);
  });

  it("writes only rows the view shows, and keeps them there", async () => {
    expect(
      await errorCode(
        as(ninaToken).rows.updateMany({
          tableId,
          updates: [{ rowId: bobId, values: { name: "Robert" } }],
        }),
      ),
    ).toBe("access_denied");
    expect(
      await errorCode(
        as(ninaToken).rows.updateMany({
          tableId,
          updates: [{ rowId: adaId, values: { team: "South" } }],
        }),
      ),
    ).toBe("row_outside_rule");
    expect(
      await errorCode(
        as(ninaToken).rows.updateMany({
          tableId,
          updates: [{ rowId: adaId, values: { diagnosis: "c" } }],
        }),
      ),
    ).toBe("access_denied");
    expect(
      await errorCode(
        as(ninaToken).rows.deleteMany({ tableId, rowIds: [bobId] }),
      ),
    ).toBe("access_denied");
    expect(
      await errorCode(
        as(ninaToken).rows.updateMany({
          tableId,
          updates: [{ rowId: adaId, values: { name: "Ada North" } }],
        }),
      ),
    ).toBe("ok");
  });

  it("leaves the shared views to others, and her own to her", async () => {
    expect(
      await errorCode(
        as(ninaToken).catalog.updateView({
          viewId: northId,
          config: { filter: { conjunction: "and", conditions: [] } },
        }),
      ),
    ).toBe("access_denied");
    expect(
      await errorCode(as(ninaToken).catalog.deleteView({ viewId: northId })),
    ).toBe("access_denied");
    expect(
      await errorCode(
        as(ninaToken).catalog.createView({
          tableId,
          name: "Everyone",
          viewType: "grid",
        }),
      ),
    ).toBe("access_denied");
    const mine = await as(ninaToken).catalog.createView({
      tableId,
      name: "Mine",
      viewType: "grid",
      personal: true,
    });
    const read = await as(ninaToken).rows.read({
      tableId,
      viewId: mine.id,
      limit: 100,
    });
    expect(names(read.rows)).toEqual(["Ada North"]);
    const copy = await as(ninaToken).catalog.duplicateView({ viewId: northId });
    const views = await as(ownerToken).catalog.views({ tableId });
    expect(views.views.some((view) => view.id === copy.id)).toBe(false);
  });
});
