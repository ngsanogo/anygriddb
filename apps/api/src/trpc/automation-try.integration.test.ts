/**
 * A trial of an automation: it reads and evaluates, and neither writes,
 * sends, calls, nor keeps a run in the history.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@anygriddb/db";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { keyRing } from "../auth/key-ring.js";
import type { Env } from "../env.js";
import { fakeSmtp } from "../mail.test-helpers.js";
import { writeSettings } from "../settings.js";
import { createTestDatabase } from "../test-database.js";
import { browserFactory, enrollTotp } from "./caller.test-helpers.js";

/** What an action posts, kept here: a trial must leave this empty. */
const posted = vi.hoisted((): Array<{ url: string; body: string }> => []);

vi.mock("../outbound/index.js", async (original) => {
  const actual = await original<typeof import("../outbound/index.js")>();
  const resolve = () =>
    Promise.resolve([{ address: "203.0.113.10", family: 4 }]);
  return {
    ...actual,
    assertOutboundTarget: (
      target: string,
      options: Parameters<typeof actual.assertOutboundTarget>[1],
    ) => actual.assertOutboundTarget(target, { ...options, resolve }),
    postOutbound: (url: string, body: string) => {
      posted.push({ url, body });
      return Promise.resolve(200);
    },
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
    expect(posted).toEqual([]);
  });

  it("refuses a script's write and says so, and still leaves the row", async () => {
    const ownerId = (
      await db
        .selectFrom("users")
        .select("id")
        .where("email", "=", `owner-${suffix}@example.org`)
        .executeTakeFirstOrThrow()
    ).id;
    await writeSettings(db, ownerId, { automationScripts: true });
    const { id: tableId } = await owner.call().catalog.createTable({
      baseId,
      name: "Notes",
      columns: [{ name: "title", label: "Title", fieldType: "text" }],
    });
    const { id: rowId } = await owner.call().rows.insert({
      tableId,
      values: { title: "Keep me" },
    });
    const { id } = await owner.call().automations.create({
      tableId,
      name: "Write from a script",
      enabled: false,
      trigger: { type: "row_created" },
      actions: [
        {
          type: "run_script",
          code: 'await records.update("Notes", input.record.id, { title: "Changed" });',
        },
      ],
      secrets: [],
    });
    const trial = await owner
      .call()
      .automations.try({ automationId: id, rowId });
    expect(trial.status).toBe("failed");
    expect(trial.error).toContain("A trial does not write");
    expect(
      (await owner.call().rows.read({ tableId, limit: 10 })).rows.find(
        (row) => row.id === rowId,
      )?.title,
    ).toBe("Keep me");
    expect(
      (await owner.call().automations.runs({ automationId: id })).runs,
    ).toEqual([]);
  });

  it("refuses a script's call and says so, and still keeps no run", async () => {
    const ownerId = (
      await db
        .selectFrom("users")
        .select("id")
        .where("email", "=", `owner-${suffix}@example.org`)
        .executeTakeFirstOrThrow()
    ).id;
    await writeSettings(db, ownerId, { automationScripts: true });
    const { id: tableId } = await owner.call().catalog.createTable({
      baseId,
      name: "Calls",
      columns: [{ name: "title", label: "Title", fieldType: "text" }],
    });
    const { id: rowId } = await owner.call().rows.insert({
      tableId,
      values: { title: "Keep me" },
    });
    const { id } = await owner.call().automations.create({
      tableId,
      name: "Call from a script",
      enabled: false,
      trigger: { type: "row_created" },
      actions: [
        {
          type: "run_script",
          code: 'await fetch("https://api.example.org/");',
        },
      ],
      secrets: [],
    });
    const trial = await owner
      .call()
      .automations.try({ automationId: id, rowId });
    expect(trial.status).toBe("failed");
    expect(trial.error).toContain("A trial does not call an address");
    expect(
      (await owner.call().automations.runs({ automationId: id })).runs,
    ).toEqual([]);
  });
});
