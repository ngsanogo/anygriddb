/**
 * "Me" in a view's filter, or in a link field's selection, is the person
 * the rows are read for, wherever they are read: whoever reads a page, the
 * creator of a public link, the owner of a calendar feed, whoever picks or
 * writes a link. Read as the text "me", "is me" kept every row out and "is
 * not me" let every row through.
 */
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { calendarFeedDocument } from "../data/calendar-feeds.js";
import { adminBench } from "./admin-bench.test-helpers.js";
import {
  enrollTotp,
  errorCode,
  joinBase,
  signUpProved,
  type TestBrowser,
} from "./caller.test-helpers.js";

const PASSWORD = "correct horse battery staple";

/** A filter on the task's holder, for whom it is read. */
const holder = (op: "has_any_of" | "has_none_of") => ({
  conjunction: "and" as const,
  conditions: [{ column: "holder", op, value: ["me"] }],
});

describe("a view read for someone who is not on its page", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let owner: TestBrowser;
  let member: TestBrowser;
  let visitor: TestBrowser;
  let baseId = "";
  let tasks = "";
  const ids = new Map<string, string>();
  const { browser, account, start } = adminBench("view_me", PASSWORD);

  beforeAll(async () => {
    ({ db, close } = await start());
    owner = browser();
    const ownerId = await signUpProved(owner, db, account("owner"));
    await enrollTotp(owner);
    baseId = (await owner.call().catalog.createBase({ name: "Work" })).id;
    member = browser();
    const memberId = await signUpProved(member, db, account("member"));
    await enrollTotp(member);
    await joinBase(db, { baseId, userId: memberId, role: "editor" });
    visitor = browser();
    tasks = (
      await owner.call().catalog.createTable({
        baseId,
        name: "Tasks",
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "holder", label: "Holder", fieldType: "user" },
          { name: "day", label: "Day", fieldType: "date" },
        ],
      })
    ).id;
    const day = new Date().toISOString().slice(0, 10);
    for (const [title, who] of [
      ["Mine", ownerId],
      ["Theirs", memberId],
      ["Nobody", undefined],
    ] as const) {
      const row = await owner.call().rows.insert({
        tableId: tasks,
        values: { title, day, ...(who ? { holder: [who] } : {}) },
      });
      ids.set(title, row.id);
    }
  }, 180_000);

  afterAll(async () => {
    await close?.();
  });

  const titles = (rows: ReadonlyArray<Record<string, unknown>>) =>
    rows.map((row) => String(row.title)).sort();

  it("is a public link's creator: the link shows the rows its view shows them", async () => {
    for (const [op, kept] of [
      ["has_any_of", ["Mine"]],
      ["has_none_of", ["Nobody", "Theirs"]],
    ] as const) {
      const view = await owner.call().catalog.createView({
        tableId: tasks,
        name: `Holder ${op} me`,
        viewType: "grid",
      });
      await owner.call().catalog.updateView({
        viewId: view.id,
        config: { filter: holder(op) },
      });
      const page = await owner
        .call()
        .rows.read({ tableId: tasks, viewId: view.id, limit: 100 });
      expect(titles(page.rows)).toEqual(kept);
      const { token } = await owner
        .call()
        .catalog.createShare({ viewId: view.id });
      const shared = await visitor.call().share.rows({ token, limit: 100 });
      expect(titles(shared.rows)).toEqual(kept);
    }
  });

  it("is a calendar feed's owner", async () => {
    const view = await member.call().catalog.createView({
      tableId: tasks,
      name: "My days",
      viewType: "calendar",
      personal: true,
    });
    await member.call().catalog.updateView({
      viewId: view.id,
      config: { startColumn: "day", filter: holder("has_any_of") },
    });
    const { url } = await member
      .call()
      .catalog.renewCalendarFeed({ viewId: view.id });
    const token = /\/ical\/([^/]+)\.ics$/.exec(url)?.[1] ?? "";
    const document =
      (await calendarFeedDocument(db, token, "https://grid.example.org")) ?? "";
    const events = [...document.matchAll(/^SUMMARY:(.*)$/gmu)].map(
      ([, summary]) => summary?.trim(),
    );
    expect(events).toEqual(["Theirs"]);
  });

  it("leaves out of a public link a saved order on a field in the trash, as a page does", async () => {
    const { id } = await owner.call().catalog.createTable({
      baseId,
      name: "Ranked",
      columns: [
        { name: "title", label: "Title", fieldType: "text" },
        { name: "rank", label: "Rank", fieldType: "number" },
      ],
    });
    for (const [title, rank] of [
      ["Second", 2],
      ["First", 1],
    ] as const) {
      await owner.call().rows.insert({ tableId: id, values: { title, rank } });
    }
    const view = await owner
      .call()
      .catalog.createView({ tableId: id, name: "By rank", viewType: "grid" });
    await owner.call().catalog.updateView({
      viewId: view.id,
      config: { sort: [{ column: "rank", direction: "asc" }] },
    });
    const { token } = await owner
      .call()
      .catalog.createShare({ viewId: view.id });
    const shown = async () =>
      (await visitor.call().share.rows({ token, limit: 100 })).rows.map((row) =>
        String(row.title),
      );
    expect(await shown()).toEqual(["First", "Second"]);
    await owner.call().catalog.deleteColumn({ tableId: id, name: "rank" });
    const page = await owner
      .call()
      .rows.read({ tableId: id, viewId: view.id, limit: 100 });
    expect(titles(page.rows)).toEqual(["First", "Second"]);
    expect((await shown()).sort()).toEqual(["First", "Second"]);
  });

  it("is whoever picks or writes a link, where a link field's selection names them", async () => {
    const notes = (
      await owner.call().catalog.createTable({
        baseId,
        name: "Notes",
        columns: [{ name: "title", label: "Title", fieldType: "text" }],
      })
    ).id;
    const note = await owner
      .call()
      .rows.insert({ tableId: notes, values: { title: "Weekly" } });
    await owner.call().catalog.addRelation({
      tableId: notes,
      name: "task",
      kind: "many_to_many",
      targetTableId: tasks,
    });
    await owner.call().catalog.updateColumn({
      tableId: notes,
      name: "task",
      config: { selectFrom: { filter: holder("has_any_of") } },
    });
    const offered = async (who: TestBrowser) =>
      (
        await who.call().rows.linkCandidates({ tableId: notes, column: "task" })
      ).rows
        .map((row) => row.label)
        .sort();
    expect(await offered(owner)).toEqual(["Mine"]);
    expect(await offered(member)).toEqual(["Theirs"]);
    const link = (title: string) =>
      member.call().rows.setLinks({
        tableId: notes,
        rowId: note.id,
        column: "task",
        targetIds: [ids.get(title) ?? ""],
      });
    expect(await errorCode(link("Mine"))).toBe("link_outside_selection");
    expect(await errorCode(link("Theirs"))).toBe("ok");
  });
});
