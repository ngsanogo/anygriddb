import { webhookConfigSchema, webhookSecretsSchema } from "@anygriddb/core";
import { formerSignature, signedHeaders } from "../../outbound/index.js";
import type { Outbound, OutboundResponse } from "../outbound.js";

export type NotifyPayload = {
  id: string;
  type: string;
  at: string;
  subject: string;
  fields: Record<string, string | number | boolean>;
  /** The page to open, for a message a person reads: never in the JSON. */
  page?: string;
  /** When this failure was over, for one sent once it was: never in the JSON. */
  endedAt?: string;
};

/** The JSON a webhook receives, signed over the exact bytes. */
export function webhookBody(event: NotifyPayload): string {
  return JSON.stringify({
    id: event.id,
    type: event.type,
    at: event.at,
    subject: event.subject,
    fields: event.fields,
  });
}

export async function sendWebhook(input: {
  config: unknown;
  secrets: unknown;
  event: NotifyPayload;
  send: Outbound;
  allowPrivate: boolean;
  mail?: unknown;
}): Promise<OutboundResponse> {
  const config = webhookConfigSchema.parse(input.config);
  const secrets = webhookSecretsSchema.parse(input.secrets);
  const body = webhookBody(input.event);
  return input.send(
    {
      url: config.url,
      method: "POST",
      body,
      headers: {
        ...(secrets.headers ?? {}),
        "content-type": "application/json",
        ...signedHeaders({ secret: secrets.secret, id: input.event.id, body }),
        // Deprecated in 0.29.0, gone in 1.0.0 (ADR 0207).
        "x-anygrid-signature": `sha256=${formerSignature(secrets.secret, body)}`,
      },
    },
    input.allowPrivate,
  );
}

export function webhookTargets(config: unknown): string[] {
  const parsed = webhookConfigSchema.safeParse(config);
  return parsed.success ? [parsed.data.url] : [];
}
