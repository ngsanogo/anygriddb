/**
 * A manager's preview of a table as a member reads it, through the real
 * router on a migrated database: a file under its name, and a field their
 * rule keeps from them on some rows said to be hidden there, as the
 * member's own page says both.
 */
import { randomBytes } from "node:crypto";
import { rowHidden } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiToken } from "../auth/tokens.js";
import { withAudit } from "../data/audit-context.js";
import { insertBase, insertTable } from "../data/schema-ops.js";
import { writeSettings } from "../settings.js";
import { createTestDatabase } from "../test-database.js";
import { plainBrowsers, signedInBrowser } from "./caller.test-helpers.js";

const suffix = randomBytes(6).toString("hex");

describe("a table previewed as a member reads it", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  const browsers = plainBrowsers(() => db);
  const page = browsers();
  const ids = { owner: "", member: "" };
  let memberToken = "";
  let tableId = "";
  const file = `att${suffix}viewas`.padEnd(30, "0");

  beforeAll(async () => {
    const created = await createTestDatabase("view_as");
    db = created.db;
    close = created.close;
    for (const name of ["owner", "member"] as const) {
      ids[name] = (
        await db
          .insertInto("users")
          .values({ email: `${name}-${suffix}@example.org`, displayName: name })
          .returning("id")
          .executeTakeFirstOrThrow()
      ).id;
    }
    await writeSettings(db, ids.owner, { mfaScope: "admins" });
    tableId = (
      await insertTable(db, ids.owner, {
        baseId: (await insertBase(db, ids.owner, { name: "Hospital" })).id,
        name: "Patients",
        columns: [
          { name: "ward", label: "Ward", fieldType: "text" },
          { name: "diagnosis", label: "Diagnosis", fieldType: "text" },
          { name: "scan", label: "Scan", fieldType: "attachment" },
        ],
      })
    ).id;
    await withAudit(db, { userId: ids.owner, source: "web" }, async (tx) => {
      await tx
        .insertInto("attributions")
        .values({
          userId: ids.member,
          role: "viewer",
          scope: "table",
          scopeId: tableId,
        })
        .execute();
      await tx
        .insertInto("attachments")
        .values({
          key: file,
          tableId,
          filename: "scan-of-the-day.txt",
          mime: "text/plain",
          size: 7,
          createdBy: ids.owner,
        })
        .execute();
    });
    memberToken = (await createApiToken(db, ids.member, "member", { days: 1 }))
      .token;
  }, 120_000);

  afterAll(async () => {
    await close?.();
  });

  it("names a file, and says a field hidden on a row, as the member's own page does", async () => {
    const owner = (await signedInBrowser(browsers, db, ids.owner)).call();
    await owner.rows.insertMany({
      tableId,
      rows: [
        { ward: "north", diagnosis: "flu", scan: [file] },
        { ward: "south", diagnosis: "cold" },
      ],
    });
    await owner.catalog.setTableAcl({
      tableId,
      userId: ids.member,
      rowFilter: null,
      columns: [
        { column: "ward", access: "read" },
        { column: "scan", access: "read" },
        {
          column: "diagnosis",
          access: "read",
          rows: {
            conjunction: "and",
            conditions: [{ column: "ward", op: "is", value: "north" }],
          },
        },
      ],
    });
    const seen = (rows: Array<Record<string, unknown>>) =>
      rows.map((row) => ({
        ward: row.ward,
        scan: row.scan,
        diagnosis: rowHidden(row, "diagnosis") ? "Hidden" : row.diagnosis,
      }));
    const { sample } = await owner.catalog.viewAs({
      tableId,
      userId: ids.member,
      limit: 10,
    });
    const own = await page
      .call({ authorization: `Bearer ${memberToken}` })
      .rows.read({ tableId, limit: 10 });
    expect(seen(sample.rows)).toEqual(seen(own.rows));
    expect(seen(sample.rows)).toEqual([
      {
        ward: "north",
        scan: [expect.objectContaining({ filename: "scan-of-the-day.txt" })],
        diagnosis: "flu",
      },
      { ward: "south", scan: null, diagnosis: "Hidden" },
    ]);
  });
});
