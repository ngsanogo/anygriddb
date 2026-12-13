import {
  alertmanagerConfigSchema,
  alertmanagerSecretsSchema,
  failureEndedBy,
  failureEndOf,
  failureSubject,
  incomingUrlSecretsSchema,
  instanceEventText,
  matrixConfigSchema,
  matrixSecretsSchema,
  trimEndRun,
} from "@anygriddb/core";
import type { Outbound, OutboundResponse } from "../outbound.js";
import type { NotifyPayload } from "./webhook.js";

type SendInput = {
  config: unknown;
  secrets: unknown;
  event: NotifyPayload;
  send: Outbound;
  allowPrivate: boolean;
  mail?: unknown;
};

function textOf(event: NotifyPayload): string {
  const text = instanceEventText(event);
  return `${text.title}\n\n${text.body}`;
}

export async function sendMatrix(input: SendInput): Promise<OutboundResponse> {
  const config = matrixConfigSchema.parse(input.config);
  const secrets = matrixSecretsSchema.parse(input.secrets);
  const room = encodeURIComponent(config.roomId);
  const base = trimEndRun(config.homeserver, "/");
  return input.send(
    {
      url: `${base}/_matrix/client/v3/rooms/${room}/send/m.room.message/${input.event.id}`,
      method: "PUT",
      body: JSON.stringify({
        msgtype: "m.text",
        body: textOf(input.event),
      }),
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${secrets.accessToken}`,
      },
    },
    input.allowPrivate,
  );
}

/**
 * POST `{ "text": … }` to an incoming webhook. Mattermost and Rocket.Chat
 * take it as they are, Zulip at its Slack-compatible address.
 */
export async function sendIncomingText(
  input: SendInput,
): Promise<OutboundResponse> {
  const secrets = incomingUrlSecretsSchema.parse(input.secrets);
  return input.send(
    {
      url: secrets.webhookUrl,
      method: "POST",
      body: JSON.stringify({ text: textOf(input.event) }),
      headers: { "content-type": "application/json" },
    },
    input.allowPrivate,
  );
}

/** How long a failure stays up when nothing says it has ended. */
const FAILURE_LASTS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * An event as an alert. Alertmanager knows an alert by its labels, and
 * drops after a few minutes one that is not sent again: a failure another
 * event ends carries a far end, and that event is the same alert, ended.
 */
function alertOf(event: NotifyPayload) {
  const { page, endedAt, ...told } = event;
  const text = instanceEventText(told);
  const failure = failureEndedBy(event.type);
  const type = failure ?? event.type;
  const subject = failureSubject(event);
  const at = new Date(event.at).getTime();
  const endsAt =
    failure !== undefined
      ? event.at
      : failureEndOf(type)
        ? (endedAt ?? new Date(at + FAILURE_LASTS_MS).toISOString())
        : undefined;
  return {
    labels: {
      alertname: type,
      ...(subject === null ? {} : { subject }),
    },
    annotations: { summary: text.title, description: text.body },
    startsAt: event.at,
    ...(endsAt === undefined ? {} : { endsAt }),
    ...(page ? { generatorURL: page } : {}),
  };
}

export async function sendAlertmanager(
  input: SendInput,
): Promise<OutboundResponse> {
  const config = alertmanagerConfigSchema.parse(input.config);
  const secrets = alertmanagerSecretsSchema.parse(input.secrets);
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (secrets.username && secrets.password) {
    headers.authorization = `Basic ${Buffer.from(`${secrets.username}:${secrets.password}`).toString("base64")}`;
  }
  return input.send(
    {
      url: `${trimEndRun(config.url, "/")}/api/v2/alerts`,
      method: "POST",
      headers,
      body: JSON.stringify([alertOf(input.event)]),
    },
    input.allowPrivate,
  );
}

export function matrixTargets(config: unknown): string[] {
  const parsed = matrixConfigSchema.safeParse(config);
  return parsed.success ? [parsed.data.homeserver] : [];
}

export function alertmanagerTargets(config: unknown): string[] {
  const parsed = alertmanagerConfigSchema.safeParse(config);
  return parsed.success ? [parsed.data.url] : [];
}
