import { z } from "zod";
import { httpsUrlSchema, type NotifyProvider } from "../provider";

export const gotifyConfigSchema = z.object({ url: httpsUrlSchema }).strict();
export const gotifySecretsSchema = z
  .object({ token: z.string().min(1).max(200) })
  .strict();

export const gotifyProvider: NotifyProvider = {
  id: "gotify",
  family: "channel",
  label: "Gotify",
  docsUrl: "https://gotify.net/docs/pushmsg",
  subscribes: true,
  singleton: false,
  fields: [
    { key: "url", kind: "url", required: true, secret: false },
    { key: "token", kind: "secret", required: true, secret: true },
  ],
  config: gotifyConfigSchema,
  secrets: gotifySecretsSchema,
};
