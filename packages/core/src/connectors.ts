/**
 * Presets an administrator starts from when registering an application
 * (ADR 0094). The connector definitions live beside the product and call
 * these same OAuth paths and the REST API. A hint is a pattern to copy,
 * with `{host}` for the connector's own address: nothing here is an
 * address the instance registers.
 */

/** The grant's addresses on this instance (ADR 0094, ADR 0098). */
export const oauthEndpoints = {
  authorize: "/oauth/authorize",
  token: "/oauth/token",
  revoke: "/oauth/revoke",
} as const;

export const connectorPresets = [
  {
    id: "n8n",
    name: "n8n",
    summary:
      "Automations that list rows, create a row, and start when a row is created.",
    redirectHint: "https://{host}/rest/oauth2-credential/callback",
  },
  {
    id: "zapier",
    name: "Zapier",
    summary:
      "Zaps that find rows, create a row, and start when a row is created.",
    redirectHint: "https://{host}/dashboard/auth/oauth/return/{app}",
  },
  {
    id: "make",
    name: "Make",
    summary:
      "Scenarios that list rows, create a row, and start when a row is created.",
    redirectHint: "https://{host}/oauth/cb/{app}",
  },
] as const;

export type ConnectorPreset = (typeof connectorPresets)[number];

/** The preset for this id, or null when it is not one of the three. */
export function connectorPreset(id: string): ConnectorPreset | null {
  return connectorPresets.find((preset) => preset.id === id) ?? null;
}
