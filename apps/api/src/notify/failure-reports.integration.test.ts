/**
 * What the operator's error store is told (ADR 0202), by the whole server:
 * a page's procedure that fails, an API request, a background task; once a
 * minute for the same failure, from the address last read while the
 * database is away, and no more once it is removed.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@tableurdb/db";
import type { FastifyInstance } from "fastify";
import { sql } from "kysely";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { keyRing } from "../auth/key-ring.js";
import { SESSION_COOKIE } from "../auth/session.js";
import { readEnv, type Env } from "../env.js";
import { createFileStore } from "../files/index.js";
import { registry } from "../observability.js";
import { processLog, type ProcessLogLine } from "../process-log.js";
import { recordingBus } from "../realtime/recording-bus.test-helpers.js";
import { createApp } from "../server.js";
import { createTestDatabase } from "../test-database.js";
import { browserFactory, enrollTotp } from "../trpc/caller.test-helpers.js";
import { failureReporter } from "./failure-reports.js";
import type { Outbound, OutboundRequest } from "./outbound.js";

const PASSWORD = "correct horse battery staple";
const sent: OutboundRequest[] = [];

vi.mock("./outbound.js", async (original) => ({
  ...(await original<typeof import("./outbound.js")>()),
  sendOutbound: (request: OutboundRequest) => {
    sent.push(request);
    return Promise.resolve({ status: 200, body: "" });
  },
}));

type Told = {
  transaction?: string;
  exception?: { values: Array<{ type: string; value: string }> };
  extra?: Record<string, number>;
};
const told = (requests: readonly OutboundRequest[] = sent) =>
  requests.map(
    (request) => JSON.parse(request.body?.split("\n")[2] ?? "null") as Told,
  );

describe("failures told to the operator's error store", () => {
  let db: Database;
  let ownerDb: Database;
  let close: (() => Promise<void>) | undefined;
  let app: FastifyInstance;
  let env: Env;
  let storeId = "";
  let admin: ReturnType<ReturnType<typeof browserFactory>>;

  const card = () =>
    db
      .selectFrom("instanceIntegrations")
      .select(["lastError", "lastDeliveryAt"])
      .where("id", "=", storeId)
      .executeTakeFirstOrThrow();

  beforeAll(async () => {
    const created = await createTestDatabase("failure_reports");
    db = created.db;
    ownerDb = created.owner.db;
    close = created.close;
    env = readEnv({
      DATABASE_URL: created.url,
      AUTH_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      PUBLIC_URL: "https://grid.example.org",
    });
    app = await createApp({
      env,
      db,
      bus: recordingBus().bus,
      files: createFileStore(env),
    });
    await app.ready();
    admin = browserFactory({
      db: () => db,
      env,
      hub: { closeUser: () => 0, closeAllBut: () => 0, closeSession: () => 0 },
    })();
    await admin.signUpFirst({
      email: "ada@example.org",
      displayName: "Ada Admin",
      password: PASSWORD,
    });
    await enrollTotp(admin);
    await admin.call().admin.stepUp({ password: PASSWORD });
    storeId = (
      await admin.call().admin.notify.create({
        provider: "sentry",
        name: "Errors",
        events: [],
        config: {},
        secrets: { dsn: "https://publickey@203.0.113.10/12" },
      })
    ).id;
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await close?.();
  });

  beforeEach(() => {
    sent.length = 0;
  });

  const ask = (url: string) =>
    app.inject({
      url,
      headers: {
        cookie: `${SESSION_COOKIE}=${admin.jar[SESSION_COOKIE] ?? ""}`,
      },
    });

  it("is told of a page's procedure, an API request and a task that fail, and of no refusal", async () => {
    expect(
      (await ask("/trpc/notifications.list?input=%7B%22limit%22%3A-5%7D"))
        .statusCode,
    ).toBe(400);
    expect((await ask("/api/v1/bases/not-an-id/tables")).statusCode).toBe(400);
    await sql`alter table notifications rename to notifications_away`.execute(
      ownerDb,
    );
    await sql`alter table bases rename to bases_away`.execute(ownerDb);
    try {
      const page = await ask(
        `/trpc/notifications.list?input=${encodeURIComponent('{"limit":5}')}`,
      );
      expect(page.statusCode).toBe(500);
      expect(page.body).not.toContain("notifications_away");
      expect(page.body).toContain('"code":"internal_error"');
      expect((await ask("/api/v1/bases")).statusCode).toBe(500);
      await sql`select graphile_worker.add_job('automation_run', '{}'::json)`.execute(
        db,
      );
      await vi.waitFor(
        () => {
          const places = told().map((event) => event.transaction);
          expect(places).toContain("notifications.list");
          expect(places).toContain("GET /api/v1/bases");
          expect(places).toContain("task automation_run");
        },
        { timeout: 20_000, interval: 100 },
      );
    } finally {
      await sql`alter table notifications_away rename to notifications`.execute(
        ownerDb,
      );
      await sql`alter table bases_away rename to bases`.execute(ownerDb);
    }
    const page = told().filter(
      (event) => event.transaction === "notifications.list",
    );
    // The fault itself, once: not again in the envelope tRPC puts it in.
    expect(page).toHaveLength(1);
    expect(page[0]?.exception?.values).toMatchObject([
      { type: "DatabaseError", value: "42P01, trpc failed" },
    ]);
    // Said once too in the log, with the request it failed.
    const lines = processLog
      .list({ level: "error", limit: 100 })
      .lines.filter((line) => line.procedure === "notifications.list");
    expect(lines).toHaveLength(1);
    expect(lines[0]?.request).toMatchObject({
      method: "GET",
      url: "/trpc/notifications.list?…",
    });
    const [task] = processLog
      .list({ level: "error", limit: 100 })
      .lines.filter((line) => line.task === "automation_run");
    expect(task?.message).toMatch(/^Failed task .* with error 'ZodError'$/);
    expect(task?.error?.type).toBe("ZodError");
    const all = JSON.stringify(sent.map((request) => request.body));
    expect(all).not.toContain("ada@example.org");
    expect(all).not.toContain(admin.jar[SESSION_COOKIE] ?? "a session");
    await vi.waitFor(async () => {
      expect((await card()).lastDeliveryAt).not.toBeNull();
    });
  }, 60_000);

  describe("by one process", () => {
    const line = (more: Partial<ProcessLogLine> = {}): ProcessLogLine => ({
      seq: 1,
      time: new Date().toISOString(),
      level: "error",
      message: "api request failed",
      error: {
        type: "TypeError",
        stack: "    at read (/app/apps/api/src/a.ts:1:1)",
      },
      ...more,
    });
    const reporter = (send: Outbound, of: Database = db) => {
      const warn = vi.fn();
      return {
        warn,
        ...failureReporter({
          db: of,
          key: env.AUTH_ENCRYPTION_KEY,
          warn,
          send,
        }),
      };
    };
    /** A store that answers `status`, and keeps what it was sent. */
    const storeOf = (status: () => number) => {
      const got: OutboundRequest[] = [];
      const send: Outbound = (request) => {
        got.push(request);
        return Promise.resolve({ status: status(), body: "" });
      };
      return { got, send };
    };

    it("tells the same failure once a minute, with how often it was met", async () => {
      const { got, send } = storeOf(() => 200);
      const { report, settled } = reporter(send);
      const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000_000);
      try {
        report(line());
        report(line());
        report(line({ seq: 2 }));
        report(line({ procedure: "rows.list" }));
        await settled();
        expect(got).toHaveLength(2);
        now.mockReturnValue(1_000_061_000);
        report(line());
        await settled();
        expect(got).toHaveLength(3);
        expect(told(got)[2]?.extra).toEqual({ "met again, not sent": 2 });
      } finally {
        now.mockRestore();
      }
    });

    it("says on its card why a report was refused, then that one was taken, and leaves a full store alone", async () => {
      let status = 403;
      const { got, send } = storeOf(() => status);
      const { report, settled } = reporter(send);
      report(line({ procedure: "a" }));
      await settled();
      expect((await card()).lastError).toBe("HTTP 403");
      status = 200;
      report(line({ procedure: "b" }));
      await settled();
      expect((await card()).lastError).toBeNull();
      status = 429;
      report(line({ procedure: "c" }));
      await settled();
      expect((await card()).lastError).toBe("HTTP 429");
      report(line({ procedure: "d" }));
      await settled();
      expect(got).toHaveLength(3);
    });

    it("warns of a store out of reach, which is no failure to report", async () => {
      const refused = Object.assign(new Error("connect"), {
        code: "ECONNREFUSED",
      });
      const { report, settled, warn } = reporter(() => Promise.reject(refused));
      report(line({ procedure: "e" }));
      await settled();
      expect(warn).toHaveBeenCalledWith(refused, "error report not sent");
      expect((await card()).lastError).toBe("Connection refused");
    });

    it("says, and counts, settings that do not open with the instance's key", async () => {
      const unread = async () =>
        (
          await registry
            .getSingleMetric("tableurdb_error_store_unread_total")
            ?.get()
        )?.values[0]?.value ?? 0;
      const before = await unread();
      const { got, send } = storeOf(() => 200);
      const { report, settled } = reporter(send);
      report(line({ procedure: "read" }));
      await settled();
      expect(got).toHaveLength(1);
      expect(await unread()).toBe(before);
      const warn = vi.fn();
      const other = failureReporter({
        db,
        key: keyRing(randomBytes(32)),
        warn,
        send,
      });
      other.report(line({ procedure: "unread" }));
      await other.close();
      expect(got).toHaveLength(1);
      expect(warn).toHaveBeenCalledWith(
        expect.anything(),
        "error store not read",
      );
      expect(await unread()).toBe(before + 1);
    });

    it("goes on telling while the database is away", async () => {
      const { got, send } = storeOf(() => 200);
      let away = false;
      const leaving = new Proxy(db, {
        get(target, name) {
          if (away) throw new Error("the database is away");
          const value: unknown = Reflect.get(target, name);
          return typeof value === "function"
            ? (value.bind(target) as unknown)
            : value;
        },
      });
      const { report, learn, settled } = reporter(send, leaving);
      // Nothing failed before: the outage is the first thing to tell.
      await learn();
      away = true;
      report(line({ procedure: "f" }));
      await settled();
      const later = Date.now() + 10_000;
      const now = vi.spyOn(Date, "now").mockReturnValue(later);
      try {
        report(line({ procedure: "g" }));
        await settled();
        expect(told(got).map((event) => event.transaction)).toEqual(["f", "g"]);
      } finally {
        now.mockRestore();
      }
    });

    it("tells nothing more once the store is removed, or the process stops", async () => {
      const { got, send } = storeOf(() => 200);
      const { report, settled, close: stop } = reporter(send);
      report(line({ procedure: "h" }));
      await stop();
      report(line({ procedure: "closed" }));
      await settled();
      expect(got).toHaveLength(1);
      const other = reporter(send);
      await other.learn();
      await admin.call().admin.notify.delete({ id: storeId });
      other.report(line({ procedure: "i" }));
      await other.close();
      expect(got).toHaveLength(1);
    });
  });
});
