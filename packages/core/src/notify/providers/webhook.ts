import { z } from "zod";
import { headerValueSchema } from "../../http-header";
import { httpsUrlSchema, type NotifyProvider } from "../provider";

/** A header an administrator may set. Hop-by-hop names are refused. */
const HEADER_NAME = /^[A-Za-z0-9-]{1,64}$/;

const FORBIDDEN_HEADERS = new Set([
  "connection",
  "content-length",
  "content-type",
  "host",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "webhook-id",
  "webhook-signature",
  "webhook-timestamp",
  "x-anygrid-signature",
]);

const headersSchema = z
  .record(z.string().regex(HEADER_NAME), headerValueSchema(500))
  .refine((headers) => Object.keys(headers).length <= 20, {
    error: "too many headers",
  })
  .refine(
    (headers) =>
      Object.keys(headers).every(
        (name) => !FORBIDDEN_HEADERS.has(name.toLowerCase()),
      ),
    { error: "reserved header" },
  );

export const webhookConfigSchema = z
  .object({
    url: httpsUrlSchema,
  })
  .strict();

export const webhookSecretsSchema = z
  .object({
    secret: z.string().min(16).max(200),
    headers: headersSchema.optional(),
  })
  .strict();

export type WebhookConfig = z.infer<typeof webhookConfigSchema>;
export type WebhookSecrets = z.infer<typeof webhookSecretsSchema>;

/** A JSON POST, signed as Standard Webhooks asks (ADR 0207). */
export const webhookProvider: NotifyProvider = {
  id: "webhook",
  family: "channel",
  label: "Webhook",
  docsUrl: "https://www.standardwebhooks.com/",
  subscribes: true,
  singleton: false,
  fields: [
    { key: "url", kind: "url", required: true, secret: false },
    { key: "secret", kind: "secret", required: true, secret: true },
    { key: "headers", kind: "headers", required: false, secret: true },
  ],
  config: webhookConfigSchema,
  secrets: webhookSecretsSchema,
};
