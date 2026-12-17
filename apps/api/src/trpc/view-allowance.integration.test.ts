/**
 * A member limited to some shared views: a read with no view follows the
 * first of them, another view is refused, and a row it does not show
 * cannot be changed.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiToken } from "../auth/tokens.js";
import { withAudit } from "../data/audit-context.js";
import { setTableAcl } from "../data/acl.js";
import { splitBaseRole, grantMember } from "../data/members.js";
import { insertBase, insertTable } from "../data/schema-ops.js";
import { writeSettings } from "../settings.js";
import { createTestDatabase } from "../test-database.js";
import { errorCode, plainBrowsers } from "./caller.test-helpers.js";

const suffix = randomBytes(6).toString("hex");

describe("a member limited to some views", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  const browsers = plainBrowsers(() => db);
  const page = browsers();
  let owner = "";
  let nina = "";
  let ownerToken = "";
  let ninaToken = "";
  let baseId = "";
  let tableId = "";
  let northId = "";

  const as = (token: string) => page.call({ authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const created = await createTestDatabase("view_allowance");
    db = created.db;
    close = created.close;
    owner = (
      await db
        .insertInto("users")
        .values({
          email: `owner-${suffix}@example.org`,
          displayName: "Owner",
        })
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
      async (tx) => {
        const view = await tx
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
            },
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return view.id;
      },
    );
    await setTableAcl(db, owner, {
      tableId,
      userId: nina,
      rowFilter: null,
      columns: [],
      viewIds: [northId],
    });
    await as(ownerToken).rows.insertMany({
      tableId,
      rows: [
        { name: "Ada", team: "North" },
        { name: "Bob", team: "South" },
      ],
    });
  });

  afterAll(async () => {
    await close?.();
  });

  it("reads the allowed view when none is named, and refuses another", async () => {
    const open = await as(ninaToken).rows.read({ tableId, limit: 100 });
    expect(open.rows.map((row) => row.name)).toEqual(["Ada"]);
    const views = await as(ninaToken).catalog.views({ tableId });
    expect(views.views.map((view) => view.name).sort()).toEqual(["North"]);
    const grid = await as(ownerToken).catalog.views({ tableId });
    const other = grid.views.find((view) => view.name !== "North");
    expect(other).toBeDefined();
    expect(
      await errorCode(
        as(ninaToken).rows.read({ tableId, viewId: other?.id, limit: 100 }),
      ),
    ).toBe("invalid_view");
    expect(
      await errorCode(
        as(ninaToken).rows.read({
          tableId,
          viewId: northId,
          ignoreViewFilter: true,
          limit: 100,
        }),
      ),
    ).toBe("invalid_view");
  });

  it("refuses a change to a row the view does not show", async () => {
    const all = await as(ownerToken).rows.read({ tableId, limit: 100 });
    const bob = all.rows.find((row) => row.name === "Bob");
    const ada = all.rows.find((row) => row.name === "Ada");
    expect(
      await errorCode(
        as(ninaToken).rows.updateMany({
          tableId,
          updates: [{ rowId: String(bob?.id), values: { name: "Robert" } }],
        }),
      ),
    ).toBe("access_denied");
    await as(ninaToken).rows.updateMany({
      tableId,
      updates: [{ rowId: String(ada?.id), values: { name: "Ada North" } }],
    });
    const after = await as(ninaToken).rows.read({ tableId, limit: 100 });
    expect(after.rows.map((row) => row.name)).toEqual(["Ada North"]);
  });
});
