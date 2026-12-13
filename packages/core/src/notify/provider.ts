import { z } from "zod";

/** Where a tool is reached: HTTPS, with no credentials in the address. */
export const httpsUrlSchema = z
  .string()
  .trim()
  .max(2_000)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  });

export type NotifyFamily =
  "channel" | "heartbeat" | "metrics" | "errors" | "traces";

export type ProviderFieldKind =
  "url" | "text" | "secret" | "number" | "select" | "strings" | "headers";

/** What the administration form draws. A secret is never sent back. */
export type ProviderField = {
  key: string;
  kind: ProviderFieldKind;
  required: boolean;
  secret: boolean;
  options?: readonly string[];
};

/**
 * One tool. The form is this description; the request it makes lives in
 * the API, so the screen never learns how the tool is called.
 */
export type NotifyProvider = {
  id: string;
  family: NotifyFamily;
  label: string;
  docsUrl: string;
  subscribes: boolean;
  /**
   * Set for a tool that keeps a failure up until it is told of its end: it
   * hears that end with the failure, checked or not, and neither is held
   * back by the channel's pace, or what it shows would not be so.
   */
  keepsFailures?: true;
  singleton: boolean;
  fields: readonly ProviderField[];
  config: z.ZodType;
  secrets: z.ZodType;
};
