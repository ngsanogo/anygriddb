/**
 * Sends queued daily and weekly digests through the instance mail relay
 * (ADR 0123). One mail per person per period, listing what waited.
 */
import {
  ceilingOf,
  effectiveTableRole,
  roleGrants,
  trimEndRun,
} from "@anygriddb/core";
import type { Database } from "@anygriddb/db";
import { loadBindings } from "../auth/access.js";
import type { KeyRing } from "../auth/key-ring.js";
import { liveBase, liveTable } from "../data/live.js";
import { resolveSmtp } from "../integrations/smtp.js";
import {
  moment,
  notificationSubject,
  phrase,
  subjectSeparator,
  type MailVoice,
} from "../mail-i18n.js";
import { sendMail, smtpReady, type SmtpConfig } from "../mail.js";
import type { NotificationKind } from "../notifications.js";
import { readAccountVoices } from "../settings.js";
import { unsubscribeUrl } from "./unsubscribe.js";

/** The lines one digest lists; it counts the rest. */
export const DIGEST_LINES = 50;

/** What waits longer, mail off or an address gone, is no longer sent. */
const DIGEST_KEEP_DAYS = ceilingOf("retention.digest_days");

export type DigestDeps = {
  db: Database;
  env: SmtpConfig & { PUBLIC_URL: string; AUTH_ENCRYPTION_KEY: KeyRing };
  log: (error: unknown, message: string) => void;
};

type DigestItem = {
  event: string;
  payload: unknown;
  createdAt: Date;
};

const BELL_SUBJECTS: ReadonlySet<string> = new Set<NotificationKind>([
  "mention",
  "reply",
  "assigned",
  "automation",
  "automation_failed",
  "webhook_disabled",
  "row_changed",
  "role_given",
  "owner_named",
  "account_locked",
  "admin_access",
  "acting_as",
  "acting_as_bases",
]);

function text(payload: unknown, key: string): string | undefined {
  if (typeof payload !== "object" || payload === null) return undefined;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

/** One line of a digest: when, then what, in the instance's language. */
export function digestLine(voice: MailVoice, item: DigestItem): string {
  const what =
    text(item.payload, "subject") ??
    (BELL_SUBJECTS.has(item.event)
      ? notificationSubject(
          voice,
          item.event as NotificationKind,
          text(item.payload, "table") ?? text(item.payload, "base") ?? "—",
        )
      : item.event);
  return `- ${moment(voice.locale, item.createdAt)} — ${what}`;
}

/** The whole text of one person's digest. */
export function digestText(
  voice: MailVoice,
  period: "daily" | "weekly",
  items: readonly DigestItem[],
  settingsUrl: string,
  stopUrl: string,
): string {
  const shown = items.slice(0, DIGEST_LINES);
  const more = items.length - shown.length;
  const count = String(items.length);
  const extra = String(more);
  const daily = period === "daily";
  const intro = phrase(voice.locale, {
    en: `What waited for you (${count}):`,
    fr: `Ce qui vous attendait (${count})\u00a0:`,
    de: `Was auf Sie gewartet hat (${count}):`,
    es: `Lo que le esperaba (${count}):`,
    pt: `O que o esperava (${count}):`,
  });
  const rest =
    more > 0
      ? [
          phrase(voice.locale, {
            en: `… and ${extra} more.`,
            fr: `… et ${extra} de plus.`,
            de: `… und ${extra} weitere.`,
            es: `… y ${extra} más.`,
            pt: `… e mais ${extra}.`,
          }),
        ]
      : [];
  const settings = phrase(voice.locale, {
    en: `Your preferences: ${settingsUrl}`,
    fr: `Vos préférences\u00a0: ${settingsUrl}`,
    de: `Ihre Einstellungen: ${settingsUrl}`,
    es: `Sus preferencias: ${settingsUrl}`,
    pt: `As suas preferências: ${settingsUrl}`,
  });
  const stop = phrase(voice.locale, {
    en: `Stop this ${period} digest: ${stopUrl}`,
    fr: `Ne plus recevoir ce résumé ${daily ? "quotidien" : "hebdomadaire"}\u00a0: ${stopUrl}`,
    de: `Diese ${daily ? "tägliche" : "wöchentliche"} Zusammenfassung nicht mehr erhalten: ${stopUrl}`,
    es: `Dejar de recibir este resumen ${daily ? "diario" : "semanal"}: ${stopUrl}`,
    pt: `Deixar de receber este resumo ${daily ? "diário" : "semanal"}: ${stopUrl}`,
  });
  return [
    intro,
    "",
    ...shown.map((item) => digestLine(voice, item)),
    ...rest,
    "",
    settings,
    stop,
  ].join("\n");
}

/**
 * The items of one person's digest they may still read when it is sent:
 * a notice of a table they no longer read, or of a table or a base gone,
 * waited up to a week and is dropped, not mailed (ADR 0123).
 */
async function stillReadable<Item extends { tableId: string | null }>(
  db: Database,
  userId: string,
  items: readonly Item[],
): Promise<Item[]> {
  const named = [
    ...new Set(items.flatMap((item) => (item.tableId ? [item.tableId] : []))),
  ];
  if (named.length === 0) return [...items];
  const [tables, bindings] = await Promise.all([
    db
      .selectFrom("dataTables")
      .innerJoin("bases", "bases.id", "dataTables.baseId")
      .select(["dataTables.id", "dataTables.baseId"])
      .where("dataTables.id", "in", named)
      .where(liveTable())
      .where(liveBase())
      .execute(),
    loadBindings(db, userId),
  ]);
  const readable = new Set(
    tables
      .filter((table) =>
        roleGrants(
          effectiveTableRole(bindings, table.id, table.baseId),
          "rows.read",
        ),
      )
      .map((table) => table.id),
  );
  return items.filter(
    (item) => item.tableId === null || readable.has(item.tableId),
  );
}

export async function sendDigests(
  deps: DigestDeps,
  period: "daily" | "weekly",
): Promise<number> {
  await deps.db
    .deleteFrom("notificationDigestItems")
    .where(
      "createdAt",
      "<",
      new Date(Date.now() - DIGEST_KEEP_DAYS * 86_400_000),
    )
    .execute();
  const { config: smtp } = await resolveSmtp(deps.db, deps.env);
  if (!smtpReady(smtp)) return 0;
  // Who is owed one, then each one's notices in turn: read at once, every
  // person's notices of the period were held together until the last mail.
  const users = await deps.db
    .selectFrom("notificationDigestItems as i")
    .innerJoin("users as u", "u.id", "i.userId")
    .select(["u.id", "u.email"])
    .where("i.period", "=", period)
    .where("u.disabledAt", "is", null)
    .distinct()
    .execute();
  if (users.length === 0) return 0;
  const voiceOf = await readAccountVoices(
    deps.db,
    users.map((user) => user.id),
  );
  const origin = trimEndRun(deps.env.PUBLIC_URL, "/");
  const settingsUrl = `${origin}/settings/account`;
  const channel = period === "daily" ? "email_daily" : "email_weekly";
  const daily = period === "daily";
  let sent = 0;
  for (const user of users) {
    const voice = voiceOf(user.id);
    const subject = `${voice.name}${subjectSeparator(voice.locale)}${phrase(
      voice.locale,
      {
        en: `${period} digest`,
        fr: `résumé ${daily ? "quotidien" : "hebdomadaire"}`,
        de: `${daily ? "tägliche" : "wöchentliche"} Zusammenfassung`,
        es: `resumen ${daily ? "diario" : "semanal"}`,
        pt: `resumo ${daily ? "diário" : "semanal"}`,
      },
    )}`;
    const queued = await deps.db
      .selectFrom("notificationDigestItems")
      .select(["id", "event", "payload", "createdAt", "tableId"])
      .where("period", "=", period)
      .where("userId", "=", user.id)
      .orderBy("createdAt", "asc")
      .execute();
    const list = await stillReadable(deps.db, user.id, queued);
    const dropped = queued.filter((item) => !list.includes(item));
    if (dropped.length > 0) {
      await deps.db
        .deleteFrom("notificationDigestItems")
        .where(
          "id",
          "in",
          dropped.map((item) => item.id),
        )
        .execute();
    }
    if (list.length === 0) continue;
    // The digest's own link stops the digest, every kind of notice in it.
    const stopUrl = unsubscribeUrl(origin, deps.env.AUTH_ENCRYPTION_KEY, {
      userId: user.id,
      event: null,
      channel,
    });
    try {
      await sendMail(smtp, voice, {
        to: user.email,
        subject,
        text: digestText(voice, period, list, settingsUrl, stopUrl),
      });
      sent += 1;
    } catch (error) {
      deps.log(error, "notification digest mail failed");
      continue;
    }
    await deps.db
      .deleteFrom("notificationDigestItems")
      .where(
        "id",
        "in",
        list.map((item) => item.id),
      )
      .execute();
  }
  return sent;
}
