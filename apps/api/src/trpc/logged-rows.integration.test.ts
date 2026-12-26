/**
 * The rows a log names (an automation's runs, a webhook's deliveries) when
 * they live in a client's database: by their titles, and a log that is
 * still read when that database does not answer.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBindings } from "../auth/access.js";
import { narrowOn } from "../data/rules.test-helpers.js";
import {
  type ClientSource,
  clientSource,
} from "../sources/client-source.test-helpers.js";
import { joinBase } from "./caller.test-helpers.js";
import type { Context } from "./context.js";
import { rowsTheyRead, type TableAccess } from "./guard.js";

describe("the rows of a client's table that a log names", () => {
  let source: ClientSource;
  let ruled = "";

  const named = async (userId: string) => [
    ...(
      await rowsTheyRead(
        { db: source.db } as Context,
        {
          user: { id: userId },
          table: source.scope.table,
          role: "viewer",
          bindings: await loadBindings(source.db, userId),
        } as unknown as TableAccess,
        ["1", "2", null, "1", "9"],
      )
    ).values(),
  ];

  beforeAll(async () => {
    source = await clientSource({
      name: "logged_rows",
      table: "wells",
      tables: (role) => [
        "create table wells (id integer primary key, label text)",
        "insert into wells values (1, 'North well'), (2, 'South well')",
        `grant select on wells to ${role}`,
      ],
    });
    ruled = (
      await source.db
        .insertInto("users")
        .values({ email: "ruled@example.com", displayName: "Ruled" })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    await joinBase(source.db, {
      baseId: source.baseId,
      userId: ruled,
      role: "viewer",
    });
    await narrowOn(source.db, source.actor, {
      tableId: source.tableId,
      userId: ruled,
      columns: [],
      rowFilter: {
        conjunction: "and",
        conditions: [
          { column: source.field("label"), op: "is", value: "North well" },
        ],
      },
    });
  }, 120_000);

  afterAll(async () => {
    await source.close();
  });

  it("are named by their titles, a deleted one said so, unless a rule may keep it", async () => {
    expect(await named(source.actor)).toEqual([
      { id: "1", title: "North well" },
      { id: "2", title: "South well" },
      { id: "9", title: null },
    ]);
    expect(await named(ruled)).toEqual([{ id: "1", title: "North well" }]);
  });

  it("are named by their keys while the client's database does not answer, none of them under a rule", async () => {
    await source.client.query("alter table wells rename to elsewhere");
    try {
      expect(await named(source.actor)).toEqual([
        { id: "1", title: "1" },
        { id: "2", title: "2" },
        { id: "9", title: "9" },
      ]);
      expect(await named(ruled)).toEqual([]);
    } finally {
      await source.client.query("alter table elsewhere rename to wells");
    }
  });
});
