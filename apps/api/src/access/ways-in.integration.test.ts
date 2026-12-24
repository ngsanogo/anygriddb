/**
 * Every way into a table's rows, as each kind of caller, on a table that is
 * live, in the trash, in a base in the trash, or that names nothing: what
 * each answers, through the server as it starts, is held to
 * `ways-in.freeze.json`. Each way guards itself today, and they do not
 * all answer alike (a refusal is a 403 here, a 404 there); the file holds
 * them as they are, so that bringing them to one guard changes only what
 * it means to. A way that opens to someone new, or closes, changes that
 * file, and is a decision of its own. `FREEZE_WRITE=1` writes the file
 * again.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Database } from "@tableurdb/db";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setUserDisabled } from "../admin.js";
import { storeAttachment } from "../attachments.js";
import { giveInstanceRole } from "../auth/instance-roles.test-helpers.js";
import {
  createSession,
  hashSessionToken,
  SESSION_COOKIE,
} from "../auth/session.js";
import { createApiToken } from "../auth/tokens.js";
import { withAudit } from "../data/audit-context.js";
import { bindRole } from "../data/members.js";
import { insertBase, insertTable } from "../data/schema-ops.js";
import { trashBase, trashTable } from "../data/trash.js";
import { readEnv } from "../env.js";
import { DiskStore } from "../files/index.js";
import { jobRunners } from "../job-runners.js";
import { runQueuedJob } from "../jobs.js";
import { recordingBus } from "../realtime/recording-bus.test-helpers.js";
import { createApp } from "../server.js";
import { findLiveTable } from "../services/rows.js";
import { writeSettings } from "../settings.js";
import { createTestDatabase } from "../test-database.js";
import { browserFactory, enrollTotp } from "../trpc/caller.test-helpers.js";

const FREEZE = new URL("./ways-in.freeze.json", import.meta.url);
const suffix = randomBytes(6).toString("hex");
/** What each table's one row holds: a read that shows it says "rows". */
const MARK = "Signed";
/** A made role that reads by a token and takes nothing out. */
const NARROW = ["rows.read", "api.access"] as const;

const STATES = [
  "live",
  "table in trash",
  "base in trash",
  "names nothing",
] as const;
type State = (typeof STATES)[number];

type Caller = { cookie?: string; bearer?: string };
type Place = { tableId: string; baseId: string; fileKey: string };

describe("every way into a table's rows", () => {
  let db: Database;
  let close: (() => Promise<void>) | undefined;
  let app: FastifyInstance;
  const callers: Record<string, Caller> = {};
  const places = {} as Record<State, Place>;
  /** The export each caller started while every table was live. */
  const jobs = new Map<string, string>();
  let administrator = "";

  const headersOf = (caller: Caller): Record<string, string> => ({
    ...(caller.cookie ? { cookie: `${SESSION_COOKIE}=${caller.cookie}` } : {}),
    ...(caller.bearer ? { authorization: `Bearer ${caller.bearer}` } : {}),
  });

  beforeAll(async () => {
    const created = await createTestDatabase("ways_in");
    db = created.db;
    close = created.close;
    const env = readEnv({
      DATABASE_URL: created.url,
      AUTH_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      PUBLIC_URL: "https://grid.example.org",
    });
    const [
      admin,
      owner,
      stranger,
      reader,
      contributor,
      narrow,
      author,
      unenrolled,
    ] = (
      await db
        .insertInto("users")
        .values(
          [
            "admin",
            "owner",
            "stranger",
            "reader",
            "contributor",
            "narrow",
            "author",
            "unenrolled",
          ].map((name) => ({
            email: `${name}-${suffix}@example.org`,
            displayName: name,
          })),
        )
        .returning("id")
        .execute()
    ).map((row) => row.id) as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    await giveInstanceRole(db, admin);
    administrator = admin;
    // An administrator owes a second factor here, and this one has none.
    await giveInstanceRole(db, unenrolled);
    // A base's owner reads here without a second factor of their own.
    await writeSettings(db, admin, { mfaScope: "admins" });
    const files = new DiskStore(await mkdtemp(join(tmpdir(), "ways-in-")));
    const browsers = browserFactory({
      db: () => db,
      env,
      hub: { closeUser: () => 0, closeAllBut: () => 0, closeSession: () => 0 },
    });
    const ownerPage = browsers();
    ownerPage.jar[SESSION_COOKIE] = (await createSession(db, owner)).token;

    const kept = (await insertBase(db, owner, { name: "Kept" })).id;
    const thrown = (await insertBase(db, owner, { name: "Thrown" })).id;
    const narrowRole = await withAudit(db, { userId: admin }, (tx) =>
      tx
        .insertInto("madeRoles")
        .values({
          name: "Reads by a token, takes nothing out",
          permissions: [...NARROW],
          createdBy: admin,
        })
        .returning(["id", "name"])
        .executeTakeFirstOrThrow(),
    );
    for (const baseId of [kept, thrown]) {
      await withAudit(db, { userId: owner, source: "web" }, async (tx) => {
        await bindRole(tx, reader, "reader", baseId);
        await bindRole(tx, contributor, "contributor", baseId);
        await bindRole(
          tx,
          narrow,
          { ...narrowRole, permissions: NARROW },
          baseId,
        );
        await bindRole(tx, author, "editor", baseId);
        await bindRole(tx, unenrolled, "editor", baseId);
      });
      // An administrator who opened the base, as ADR 0074 lets them.
      await db
        .insertInto("emergencyAccess")
        .values({
          baseId,
          userId: admin,
          reason: "A frozen answer",
          expiresAt: new Date(Date.now() + 3_600_000),
        })
        .execute();
    }

    const place = async (baseId: string, name: string): Promise<Place> => {
      const { id: tableId } = await insertTable(db, owner, {
        baseId,
        name,
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "doc", label: "Doc", fieldType: "attachment" },
        ],
      });
      const { key: fileKey } = await storeAttachment(db, files, {
        tableId,
        userId: owner,
        filename: "contract.txt",
        bytes: Buffer.from("contract"),
      });
      await ownerPage
        .call()
        .rows.insert({ tableId, values: { title: MARK, doc: [fileKey] } });
      return { tableId, baseId, fileKey };
    };
    places.live = await place(kept, "Live");
    places["table in trash"] = await place(kept, "Thrown away");
    places["base in trash"] = await place(thrown, "In a base thrown away");
    places["names nothing"] = {
      tableId: randomUUID(),
      baseId: randomUUID(),
      fileKey: `att${randomBytes(16).toString("hex")}`.slice(0, 30),
    };

    const session = async (userId: string) =>
      (await createSession(db, userId)).token;
    const token = async (userId: string) =>
      (await createApiToken(db, userId, "ways in", { days: 1 })).token;
    const adminPage = browsers();
    adminPage.jar[SESSION_COOKIE] = await session(admin);
    // An administrator reads only once their second factor is set.
    await enrollTotp(adminPage);
    // The same administrator in another session, acting as the stranger
    // (ADR 0091): the stranger's roles, none, and not the bases the
    // administrator has open.
    const acting = await session(admin);
    await db
      .updateTable("sessions")
      .set({
        impersonatedUserId: stranger,
        impersonateUntil: new Date(Date.now() + 1_800_000),
      })
      .where("tokenHash", "=", hashSessionToken(acting))
      .execute();
    Object.assign(callers, {
      nobody: {},
      "owner, by session": { cookie: ownerPage.jar[SESSION_COOKIE] },
      "owner, by token": { bearer: await token(owner) },
      "stranger, by session": { cookie: await session(stranger) },
      "stranger, by token": { bearer: await token(stranger) },
      "reader, by token": { bearer: await token(reader) },
      "contributor, by token": { bearer: await token(contributor) },
      "a role without data.export, by token": { bearer: await token(narrow) },
      "administrator in emergency access, by session": {
        cookie: adminPage.jar[SESSION_COOKIE],
      },
      "administrator in emergency access, by token": {
        bearer: await token(admin),
      },
      "administrator acting as the stranger, by session": { cookie: acting },
      "administrator who owes a second factor, by session": {
        cookie: await session(unenrolled),
      },
      "administrator who owes a second factor, by token": {
        bearer: await token(unenrolled),
      },
      "disabled author, by session": { cookie: await session(author) },
      "disabled author, by token": { bearer: await token(author) },
    } satisfies Record<string, Caller>);

    const bus = recordingBus().bus;
    app = await createApp({ env, db, bus, files });
    await app.ready();

    // Each caller's export of each table, made and run while all is live.
    const runners = jobRunners({ db, bus, files, log: () => undefined });
    for (const [name, caller] of Object.entries(callers)) {
      for (const state of [
        "live",
        "table in trash",
        "base in trash",
      ] as const) {
        const started = await app.inject({
          method: "POST",
          url: "/trpc/jobs.startExport",
          headers: { ...headersOf(caller), "content-type": "application/json" },
          payload: JSON.stringify({ tableId: places[state].tableId }),
        });
        const jobId = (
          JSON.parse(started.body) as { result?: { data?: { jobId?: string } } }
        ).result?.data?.jobId;
        if (!jobId) continue;
        await runQueuedJob(
          { db, bus, files, log: () => undefined },
          jobId,
          runners,
          new AbortController().signal,
        );
        jobs.set(`${name}/${state}`, jobId);
      }
    }

    await setUserDisabled(db, admin, author, true);
    const thrownTable = await findLiveTable(
      db,
      places["table in trash"].tableId,
    );
    if (!thrownTable) throw new Error("no table to throw away");
    await trashTable(db, owner, thrownTable);
    await trashBase(db, owner, thrown);
  }, 180_000);

  afterAll(async () => {
    await app.close();
    await close?.();
  });

  /** The code an answer carries, wherever its way puts it. */
  function codeIn(value: unknown): string | undefined {
    if (typeof value !== "object" || value === null) return undefined;
    const record = value as Record<string, unknown>;
    for (const key of ["reason", "error", "data"]) {
      const inner = codeIn(record[key]);
      if (inner) return inner;
    }
    const code = record.code;
    return typeof code === "string" && /^[a-z][a-z_]*$/.test(code)
      ? code
      : undefined;
  }

  function parsed(body: string): unknown {
    // MCP may answer as a stream of one event.
    const data = /^data: (.*)$/m.exec(body)?.[1] ?? body;
    try {
      return JSON.parse(data) as unknown;
    } catch {
      return undefined;
    }
  }

  /** An answer as the freeze writes it: its status, then rows or a code. */
  function told(answer: LightMyRequestResponse, shows = MARK): string {
    const status = String(answer.statusCode);
    if (answer.statusCode < 300) {
      return `${status} ${answer.body.includes(shows) ? "rows" : "nothing"}`;
    }
    const code = codeIn(parsed(answer.body));
    return code ? `${status} ${code}` : status;
  }

  const get = (url: string, caller: Caller) =>
    app.inject({ method: "GET", url, headers: headersOf(caller) });

  async function tool(caller: Caller, tableId: string): Promise<string> {
    const answer = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: {
        ...headersOf(caller),
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      payload: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "list_records", arguments: { tableId } },
      }),
    });
    const result = (
      parsed(answer.body) as
        | { result?: { isError?: boolean; content?: Array<{ text?: string }> } }
        | undefined
    )?.result;
    if (answer.statusCode !== 200 || !result) return told(answer);
    const text = result.content?.[0]?.text ?? "";
    if (result.isError) return `refused ${codeIn(parsed(text)) ?? "?"}`;
    return `200 ${text.includes(MARK) ? "rows" : "nothing"}`;
  }

  /** What a socket answers to a subscription to one channel. */
  async function subscribed(caller: Caller, channel: string): Promise<string> {
    const socket = await app.injectWS("/ws", { headers: headersOf(caller) });
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        socket.terminate();
        resolve("no answer");
      }, 5_000);
      const end = (said: string) => {
        clearTimeout(timer);
        resolve(said);
        socket.close();
      };
      socket.on("close", (code: number) => {
        end(`closed ${String(code)}`);
      });
      socket.on("message", (raw: Buffer) => {
        const message = parsed(raw.toString()) as { type?: string } | undefined;
        if (message?.type === "subscribed") end("subscribed");
        if (message?.type === "error") end("refused");
      });
      socket.send(JSON.stringify({ type: "subscribe", channel }));
    });
  }

  const WAYS: Record<
    string,
    (caller: Caller, place: Place, jobId: string | undefined) => Promise<string>
  > = {
    "rows.read (procedure)": async (caller, { tableId }) =>
      told(
        await get(
          `/trpc/rows.read?input=${encodeURIComponent(JSON.stringify({ tableId }))}`,
          caller,
        ),
      ),
    "records (REST)": async (caller, { tableId }) =>
      told(await get(`/api/v1/tables/${tableId}/records`, caller)),
    "changes (REST)": async (caller, { tableId }) =>
      told(await get(`/api/v1/tables/${tableId}/changes`, caller)),
    "list_records (MCP)": (caller, { tableId }) => tool(caller, tableId),
    "a cell's file": async (caller, { fileKey }) =>
      told(await get(`/api/attachments/${fileKey}`, caller), "contract"),
    "export (download)": async (caller, { tableId }) =>
      told(await get(`/api/export/${tableId}?format=csv`, caller)),
    "jobs.startExport (procedure)": async (caller, { tableId }) => {
      const answer = await app.inject({
        method: "POST",
        url: "/trpc/jobs.startExport",
        headers: { ...headersOf(caller), "content-type": "application/json" },
        payload: JSON.stringify({ tableId }),
      });
      return answer.statusCode < 300
        ? `${String(answer.statusCode)} started`
        : told(answer);
    },
    "a job's file, made while live": async (caller, _place, jobId) =>
      jobId ? told(await get(`/api/jobs/${jobId}/file`, caller)) : "no job",
    "socket, the table's channel": (caller, { tableId }) =>
      subscribed(caller, tableId),
    "socket, its base's channel": (caller, { baseId }) =>
      subscribed(caller, baseId),
  };

  it("answers what the freeze says, way by way", async () => {
    const answers: Record<string, Record<string, Record<string, string>>> = {};
    for (const [way, ask] of Object.entries(WAYS)) {
      answers[way] = {};
      for (const [name, caller] of Object.entries(callers)) {
        const byState: Record<string, string> = {};
        for (const state of STATES) {
          byState[state] = await ask(
            caller,
            places[state],
            jobs.get(`${name}/${state}`),
          );
        }
        answers[way][name] = byState;
      }
    }
    if (process.env.FREEZE_WRITE) {
      writeFileSync(FREEZE, `${JSON.stringify(answers, null, 2)}\n`);
    }
    const frozen = JSON.parse(readFileSync(FREEZE, "utf8")) as Record<
      string,
      unknown
    >;
    expect(Object.keys(answers)).toEqual(Object.keys(frozen));
    for (const [way, answered] of Object.entries(answers)) {
      expect.soft(answered, way).toEqual(frozen[way]);
    }
  }, 180_000);

  it("answers maintenance on a cell's file and the export as REST does", async () => {
    const asked = ["records (REST)", "a cell's file", "export (download)"];
    const answers = async (name: string) => {
      const told: string[] = [];
      for (const way of asked) {
        const ask = WAYS[way];
        if (!ask) throw new Error(`no way named ${way}`);
        told.push(await ask(callers[name] ?? {}, places.live, undefined));
      }
      return told;
    };
    const owner = "owner, by session";
    const admin = "administrator in emergency access, by session";
    const before = { owner: await answers(owner), admin: await answers(admin) };
    await writeSettings(db, administrator, { maintenance: true });
    try {
      expect({
        owner: await answers(owner),
        token: await answers("owner, by token"),
        admin: await answers(admin),
      }).toEqual({
        owner: asked.map(() => "503 instance_maintenance"),
        token: asked.map(() => "503 instance_maintenance"),
        // An administrator works on through it.
        admin: before.admin,
      });
    } finally {
      await writeSettings(db, administrator, { maintenance: false });
    }
    expect(await answers(owner)).toEqual(before.owner);
  });
});
