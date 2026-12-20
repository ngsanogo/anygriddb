/**
 * The sign-in trail (ADRs 0042, 0043): who signed in, failed, or signed
 * out, what an administrator did to an account, and who changed which
 * setting. It never holds an email, a password, or a token: an account id
 * when one is known, a short method, a stable detail code, and the client
 * address, kept six months to a year as the instance says.
 */
import { isIP } from "node:net";
import type {
  InstanceSettings,
  SignInDetail,
  SignInMethod,
} from "@anygriddb/core";
import type { AuthAction, Database, Tx } from "@anygriddb/db";
import { sql } from "kysely";
import { loggedError } from "../logged-error.js";

/** Only an address is kept: anything else a proxy sent is dropped. */
function clientAddress(raw: string | null | undefined): string | null {
  return raw && isIP(raw) !== 0 ? raw : null;
}

type AuthEvent = {
  /** The account concerned, when known. */
  userId?: string | null;
  /** The administrator who acted on it. */
  actorId?: string | null;
  method?: SignInMethod | null;
  ip?: string | null;
} & (
  | {
      action: Exclude<AuthAction, "acting_as_started">;
      detail?: SignInDetail | null;
    }
  /** The reason the administrator typed. */
  | { action: "acting_as_started"; detail: string }
);

/** An account's event the channels will not hear of: said, never thrown. */
function unqueued(error: unknown, message: string): void {
  console.error(message, loggedError(error));
}

export async function recordAuthEvent(
  db: Database,
  event: AuthEvent,
): Promise<void> {
  const ip = clientAddress(event.ip);
  await db
    .insertInto("authEvents")
    .values({
      action: event.action,
      userId: event.userId ?? null,
      actorId: event.actorId ?? null,
      method: event.method ?? null,
      detail: event.detail ?? null,
      ip,
    })
    .execute();
  if (
    (event.action === "account_created" || event.action === "account_erased") &&
    event.userId
  ) {
    const { emitInstanceEvent } = await import("../notify/dispatch.js");
    await emitInstanceEvent(db, unqueued, {
      type:
        event.action === "account_created" ? "user.created" : "user.deleted",
      subject: event.userId,
      fields: {},
    });
  }
  await askCollectors(db, event.action);
}

/**
 * What an administrator who disables an account leaves: its sessions end,
 * and the trail says who disabled it, then that sessions ended when some
 * were open.
 */
export async function closeDisabled(
  tx: Tx,
  userId: string,
  actorId: string,
): Promise<void> {
  const by = { userId, actorId, method: "admin" } as const;
  await recordAuthEvent(tx, { ...by, action: "account_disabled" });
  const ended = await tx
    .deleteFrom("sessions")
    .where("userId", "=", userId)
    .executeTakeFirst();
  if (ended.numDeletedRows > 0n) {
    await recordAuthEvent(tx, {
      ...by,
      action: "session_revoked",
      detail: "admin_disable",
    });
  }
}

/**
 * Asks the collectors' run for an event they watch (ADR 0175), so that it
 * leaves within seconds: the run reads it from the trail, and the run every
 * minute takes over when this one is lost. Said, never thrown: the event is
 * already on the trail.
 */
async function askCollectors(db: Database, action: AuthAction): Promise<void> {
  try {
    const { COLLECTED_ACTIONS } = await import("../integrations/siem.js");
    if (!COLLECTED_ACTIONS.includes(action)) return;
    const { addJob, TASKS, SIGN_IN_FEED_QUEUE } =
      await import("../queue/jobs.js");
    await addJob(
      db,
      TASKS.signInFeed,
      {},
      {
        jobKey: TASKS.signInFeed,
        maxAttempts: 1,
        queueName: SIGN_IN_FEED_QUEUE,
      },
    );
  } catch (error) {
    unqueued(error, "sign-in feed not asked");
  }
}

/**
 * Deletes events older than the instance keeps them, and says so on the
 * trail when some went (ADR 0154): the store's owner deletes and writes
 * the purge under who chose the retention, so the application cannot
 * delete from the trail itself, nor take more than the instance keeps.
 * The purge is sent to the collectors as any event of the trail is.
 */
export async function purgeAuthEvents(
  db: Database,
  retentionDays: InstanceSettings["authRetentionDays"],
): Promise<number> {
  const { rows } = await sql<{ gone: number }>`
    select gone from ag_purge_auth_events(${retentionDays}::int, now())
  `.execute(db);
  const gone = rows[0]?.gone ?? 0;
  // The purge wrote its own event on the trail, for the collectors too.
  if (gone > 0) await askCollectors(db, "trail_purged");
  return gone;
}
