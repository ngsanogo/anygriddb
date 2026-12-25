/**
 * A trial of an automation: it reads and evaluates, and neither writes,
 * sends, calls, nor keeps a run in the history.
 */
import { randomBytes } from "node:crypto";
import type { AutomationAction } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { keyRing } from "../auth/key-ring.js";
import type { Env } from "../env.js";
import { fakeSmtp } from "../mail.test-helpers.js";
import { writeSettings } from "../settings.js";
import { createTestDatabase } from "../test-database.js";
import { browserFactory, enrollTotp } from "./caller.test-helpers.js";

/** What an action posts: a trial must never call it. */
const posts = vi.hoisted(() => vi.fn(() => Promise.resolve(200)));

vi.mock("../outbound/index.js", async (original) => {
  const real = await original<typeof import("../outbound/index.js")>();
  const resolve = async () => [{ address: "203.0.113.10", family: 4 }];
  return {
    ...real,
    postOutbound: posts,
    assertOutboundTarget: (
      target: string,
      options: Parameters<typeof real.assertOutboundTarget>[1],
    ) => real.assertOutboundTarget(target, { ...options, resolve }),
  };
});

const suffix = randomBytes(6).toString("hex");
const PASSWORD = "correct horse battery staple";

describe("a trial of an automation", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let smtp: Awaited<ReturnType<typeof fakeSmtp>>;
  let env: Env;
  let owner: ReturnType<ReturnType<typeof browserFactory>>;
  let baseId = "";

  beforeAll(async () => {
    const created = await createTestDatabase("automation_try");
    db = created.db;
    close = created.close;
    smtp = await fakeSmtp();
    env = {
      AUTH_ENCRYPTION_KEY: keyRing(randomBytes(32)),
      PUBLIC_URL: "https://grid.example.org",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: smtp.port,
      SMTP_FROM: "grid@example.org",
    } as unknown as Env;
    const hub = {
      closeUser: () => 0,
      closeAllBut: () => 0,
      closeSession: () => 0,
    };
    owner = browserFactory({ db: () => db, env, hub })();
    await owner.signUpFirst({
      email: `owner-${suffix}@example.org`,
      displayName: "Olive Owner",
      password: PASSWORD,
    });
    await enrollTotp(owner);
    baseId = (await owner.call().catalog.createBase({ name: "Trials" })).id;
  }, 120_000);

  afterAll(async () => {
    await smtp.close();
    await close?.();
  });

  it("leaves every row as it is, sends no mail, calls no address, and keeps no run", async () => {
    const { id: tableId } = await owner.call().catalog.createTable({
      baseId,
      name: "Samples",
      columns: [
        { name: "title", label: "Title", fieldType: "text" },
        { name: "state", label: "State", fieldType: "text" },
      ],
    });
    const { id: rowId } = await owner.call().rows.insert({
      tableId,
      values: { title: "Write the report", state: "open" },
    });
    const { id } = await owner.call().automations.create({
      tableId,
      name: "Mark checked",
      enabled: false,
      trigger: { type: "row_created" },
      actions: [
        { type: "update_record", values: { state: "checked" } },
        {
          type: "send_email",
          to: "ada@example.org",
          subject: "Checked",
          body: "Done",
        },
        {
          type: "call_webhook",
          url: "https://hooks.example.org/in",
          body: "{}",
          headers: { "X-Title": "{{title}}" },
        },
      ],
    });
    const trial = await owner.call().automations.try({ automationId: id });
    expect(trial).toMatchObject({ status: "success", trial: true });
    expect(trial.steps.map((step) => step.type)).toEqual([
      "1.update_record",
      "2.send_email",
      "3.call_webhook",
    ]);
    expect(
      (await owner.call().rows.read({ tableId, limit: 10 })).rows.find(
        (row) => row.id === rowId,
      )?.state,
    ).toBe("open");
    expect(
      (await owner.call().automations.runs({ automationId: id })).runs,
    ).toEqual([]);
    expect(smtp.received).toEqual([]);
    expect(posts).not.toHaveBeenCalled();

    // What the real call would refuse, the trial says.
    await owner.call().rows.updateMany({
      tableId,
      updates: [{ rowId, values: { title: "Łódź" } }],
    });
    const refused = await owner.call().automations.try({ automationId: id });
    expect(refused.status).toBe("failed");
    expect(refused.steps.map((step) => step.ok)).toEqual([true, true, false]);
    expect(refused.error).toContain("header");
  });

  it("plays every kind of step without writing, sending, calling or telling", async () => {
    const { id: ownerId } = await db
      .selectFrom("users")
      .select("id")
      .where("email", "=", `owner-${suffix}@example.org`)
      .executeTakeFirstOrThrow();
    const { id: tableId } = await owner.call().catalog.createTable({
      baseId,
      name: "Every kind",
      columns: [
        { name: "title", label: "Title", fieldType: "text" },
        { name: "state", label: "State", fieldType: "text" },
      ],
    });
    await owner.call().rows.insertMany({
      tableId,
      rows: [
        { title: "First", state: "open" },
        { title: "Second", state: "open" },
      ],
    });
    const write = { type: "update_record", values: { state: "changed" } };
    // One of each kind, or the record does not compile: a kind added to
    // the schema is played here, or says below which test holds its trial.
    const KINDS: Record<AutomationAction["type"], object | string> = {
      update_record: write,
      create_record: {
        type: "create_record",
        tableId,
        values: { title: "Made" },
      },
      delete_record: { type: "delete_record" },
      send_email: {
        type: "send_email",
        to: "ada@example.org",
        subject: "Tried",
        body: "{{title}}",
      },
      call_webhook: {
        type: "call_webhook",
        url: "https://hooks.example.org/in",
      },
      send_slack: {
        type: "send_slack",
        url: "https://hooks.example.org/chat",
        message: "{{title}}",
      },
      send_teams: {
        type: "send_teams",
        url: "https://hooks.example.org/team",
        message: "{{title}}",
      },
      notify: { type: "notify", users: [ownerId], message: "{{title}}" },
      branch: {
        type: "branch",
        when: {
          conjunction: "and",
          conditions: [{ column: "state", op: "is", value: "open" }],
        },
        then: [write, { type: "delete_record" }],
      },
      for_each: {
        type: "for_each",
        tableId,
        actions: [write, { type: "delete_record" }],
      },
      run_script: "the scripts' tests below",
      import_file: "automation-import.integration.test.ts",
    };
    const played = Object.values(KINDS).filter(
      (step): step is object => typeof step === "object",
    );
    const before = await db
      .selectFrom("notifications")
      .select("id")
      .where("userId", "=", ownerId)
      .execute();
    posts.mockClear();
    const { id } = await owner.call().automations.create({
      tableId,
      name: "Every kind",
      enabled: false,
      trigger: { type: "row_created" },
      actions: played as never,
    });
    const trial = await owner.call().automations.try({ automationId: id });
    expect(trial.steps.filter((step) => !step.ok)).toEqual([]);
    expect(trial).toMatchObject({ status: "success", trial: true });
    // Each kind was reached, those a branch and a loop hold included.
    expect(trial.steps.length).toBeGreaterThanOrEqual(played.length);

    const { rows } = await owner.call().rows.read({ tableId, limit: 10 });
    expect(rows.map((row) => [row.title, row.state]).sort()).toEqual([
      ["First", "open"],
      ["Second", "open"],
    ]);
    expect(smtp.received).toEqual([]);
    expect(posts).not.toHaveBeenCalled();
    expect(
      await db
        .selectFrom("notifications")
        .select("id")
        .where("userId", "=", ownerId)
        .execute(),
    ).toEqual(before);
    expect(
      (await owner.call().automations.runs({ automationId: id })).runs,
    ).toEqual([]);
  });

  it.each([
    [
      "write",
      'await records.update("Notes write", input.record.id, { title: "Changed" });',
      "A trial does not write",
    ],
    [
      "call",
      'await fetch("https://api.example.org/");',
      "A trial does not call an address",
    ],
  ])(
    "refuses a script's %s and says so, and leaves the row and the history",
    async (what, code, refusal) => {
      const { id: ownerId } = await db
        .selectFrom("users")
        .select("id")
        .where("email", "=", `owner-${suffix}@example.org`)
        .executeTakeFirstOrThrow();
      await writeSettings(db, ownerId, { automationScripts: true });
      const { id: tableId } = await owner.call().catalog.createTable({
        baseId,
        name: `Notes ${what}`,
        columns: [{ name: "title", label: "Title", fieldType: "text" }],
      });
      const { id: rowId } = await owner.call().rows.insert({
        tableId,
        values: { title: "Keep me" },
      });
      const { id: automationId } = await owner.call().automations.create({
        tableId,
        name: `A script's ${what}`,
        enabled: false,
        trigger: { type: "row_created" },
        actions: [{ type: "run_script", code }],
        secrets: [],
      });
      const trial = await owner.call().automations.try({ automationId, rowId });
      expect(trial.status).toBe("failed");
      expect(trial.error).toContain(refusal);
      const { rows } = await owner.call().rows.read({ tableId, limit: 10 });
      expect(rows.map((row) => row.title)).toEqual(["Keep me"]);
      const { runs } = await owner.call().automations.runs({ automationId });
      expect(runs).toEqual([]);
    },
  );
});
