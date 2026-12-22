/**
 * Tells the operator's error store each failure this process writes in its
 * log (ADR 0202). It listens to the log rather than to each door a failure
 * comes through: a page's procedure, the APIs, MCP, a background task and
 * the process itself all end there, already without message or value.
 */
import { ceilingOf, sentrySecretsSchema } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { decryptSecret } from "../auth/crypto.js";
import type { KeyRing } from "../auth/key-ring.js";
import { errorStoreUnreadCounted, scrapeReader } from "../observability.js";
import type { ProcessLogFailure, ProcessLogLine } from "../process-log.js";
import { relaxationAllows } from "../relaxations.js";
import { notifyFailureText, sendOutbound, type Outbound } from "./outbound.js";
import { failureEvent, sentryRequest } from "./sentry.js";

/** One failure met again and again is told once a minute, with its count. */
const SAME_FAILURE_MS = ceilingOf("reports.same_failure_ms");
/** A store that answers 429 is left alone this long. */
const REFUSED_MS = 60_000;
const STORE_KEPT_MS = 5_000;
const MAX_AT_ONCE = ceilingOf("reports.at_once");
/** As many failures are told apart as the log keeps lines. */
const MAX_FAILURES_KNOWN = ceilingOf("logs.lines_kept");
/** How long a stop waits for the last failures to leave. */
const SETTLE_MS = 3_000;

type Store = { id: string; dsn: string; allowPrivate: boolean };

type FailureReporter = {
  report: (line: ProcessLogLine) => void;
  /**
   * Reads the store now. The first failure of a process may be that its
   * database is gone, which is then too late to ask for it.
   */
  learn: () => Promise<void>;
  /** What is being sent has left, or a stop has waited for it enough. */
  settled: () => Promise<void>;
  /** No more is told, once what is being sent has left. */
  close: () => Promise<void>;
};

const reporters = new Set<() => Promise<void>>();

/** Saved or removed in Administration: read again at once. */
export function errorStoreChanged(): void {
  for (const learn of reporters) void learn();
}

async function readStore(
  db: Database,
  key: KeyRing,
): Promise<Store | undefined> {
  const row = await db
    .selectFrom("instanceIntegrations")
    .select(["id", "secretsCiphertext", "secretsNonce"])
    .where("provider", "=", "sentry")
    .where("enabled", "=", true)
    .executeTakeFirst();
  if (!row?.secretsCiphertext || !row.secretsNonce) return undefined;
  const { dsn } = sentrySecretsSchema.parse(
    JSON.parse(
      decryptSecret(row.secretsCiphertext, row.secretsNonce, key, "notify"),
    ),
  );
  return {
    id: row.id,
    dsn,
    allowPrivate: await relaxationAllows(db, "notify.private_networks"),
  };
}

/** What makes two failures one: where, what, and the line it came from. */
function sameness(line: ProcessLogLine): string {
  const told = [line.procedure ?? line.task ?? line.request?.method ?? ""];
  let error: ProcessLogFailure | undefined = line.error;
  if (!error) told.push(line.message);
  while (error) {
    told.push(error.type, error.code ?? "", error.stack?.split("\n")[0] ?? "");
    error = error.cause;
  }
  return told.join("\n");
}

export function failureReporter(deps: {
  db: Database;
  key: KeyRing;
  /** Never an error: a report of the report would not end. */
  warn: (error: unknown, message: string) => void;
  send?: Outbound;
}): FailureReporter {
  const send = deps.send ?? sendOutbound;
  const known = new Map<string, { at: number; unsent: number }>();
  const leaving = new Set<Promise<void>>();
  let read = scrapeReader<{ store: Store | undefined }>();
  let kept: { at: number; store?: Store } | undefined;
  /** How many times the store changed: an answer asked before is stale. */
  let changes = 0;
  let closed = false;
  let refusedUntil = 0;
  let saidOnScreen: string | null | undefined;

  /** The store as saved. While the database is down, the one last read. */
  async function store(): Promise<Store | undefined> {
    const now = Date.now();
    if (kept && now - kept.at < STORE_KEPT_MS) return kept.store;
    const asked = changes;
    const answer = await read(async () => ({
      // The reader keeps a failure to itself: said here, once a read.
      store: await readStore(deps.db, deps.key).catch((error: unknown) => {
        errorStoreUnreadCounted();
        deps.warn(error, "error store not read");
        throw error;
      }),
    }));
    if (!answer) {
      // Not asked of a database that is away for each failure it causes.
      if (kept) kept.at = now;
      return kept?.store;
    }
    if (asked !== changes) return store();
    kept = { at: now, ...(answer.store ? { store: answer.store } : {}) };
    return answer.store;
  }

  async function learn(): Promise<void> {
    changes += 1;
    kept = undefined;
    saidOnScreen = undefined;
    read = scrapeReader();
    await store();
  }
  reporters.add(learn);

  /** The card in Administration says whether the store takes what it is sent. */
  async function tell(id: string, failure: string | null): Promise<void> {
    if (failure === saidOnScreen) return;
    const now = new Date();
    await deps.db
      .updateTable("instanceIntegrations")
      .set({ lastDeliveryAt: now, lastError: failure, updatedAt: now })
      .where("id", "=", id)
      .execute();
    saidOnScreen = failure;
  }

  async function leave(line: ProcessLogLine, unsent: number): Promise<void> {
    const to = await store();
    if (!to) return;
    const event = failureEvent(line);
    const request = sentryRequest(to.dsn, {
      ...event,
      ...(unsent > 0 ? { extra: { "met again, not sent": unsent } } : {}),
    });
    if (!request) return;
    let failure: string | null = null;
    try {
      const { status } = await send(request, to.allowPrivate);
      if (status === 429) refusedUntil = Date.now() + REFUSED_MS;
      if (status < 200 || status >= 300) failure = `HTTP ${String(status)}`;
    } catch (error) {
      failure = notifyFailureText(error);
      deps.warn(error, "error report not sent");
    }
    await tell(to.id, failure).catch((error: unknown) => {
      deps.warn(error, "error store's state not written");
    });
  }

  async function settled(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const enough = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SETTLE_MS);
    });
    await Promise.race([Promise.allSettled(leaving), enough]);
    clearTimeout(timer);
  }

  return {
    learn,
    settled,
    async close() {
      closed = true;
      reporters.delete(learn);
      await settled();
    },
    report(line) {
      if (closed) return;
      const now = Date.now();
      const same = sameness(line);
      const before = known.get(same) ?? { at: 0, unsent: 0 };
      const held =
        now < refusedUntil ||
        leaving.size >= MAX_AT_ONCE ||
        now - before.at < SAME_FAILURE_MS;
      // Set again, it goes to the end: the first is the one met longest ago.
      known.delete(same);
      known.set(
        same,
        held
          ? { at: before.at, unsent: before.unsent + 1 }
          : { at: now, unsent: 0 },
      );
      const oldest = known.keys().next();
      if (known.size > MAX_FAILURES_KNOWN && !oldest.done) {
        known.delete(oldest.value);
      }
      if (held) return;
      const sent = leave(line, before.unsent)
        .catch((error: unknown) => {
          deps.warn(error, "error report not sent");
        })
        .finally(() => leaving.delete(sent));
      leaving.add(sent);
    },
  };
}
