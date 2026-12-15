/**
 * Paths whose last part is a secret: a public share, a file sent to a
 * public form, an invitation, a password reset, a sign-up's link, a
 * calendar feed, a webhook automation's address.
 */
const SECRET_PREFIXES = [
  "/s/",
  "/api/shares/",
  "/invite/",
  "/reset/",
  "/signup/",
  "/notify/unsubscribe/",
  "/ical/",
  "/hooks/automations/",
];

/**
 * A record of the API named in its path: by the key of a client's table,
 * which may be an address, a name or a number someone is known by.
 */
const RECORD = /^(\/api\/v1\/tables\/[^/]+\/records\/)[^/]+/;

/**
 * A request's address as logs keep it: the secret part of a path that has
 * one masked, a record's key too, and no query string, which carries tRPC
 * inputs (share tokens, searches) and other people's words.
 */
export function logUrl(url: string): string {
  const query = url.search(/[?#]/);
  const path = query === -1 ? url : url.slice(0, query);
  const rest = query === -1 ? "" : "?…";
  const prefix = SECRET_PREFIXES.find((item) => path.startsWith(item));
  if (prefix) return `${prefix}…${rest}`;
  return `${path.replace(RECORD, (_, records: string) => `${records}…`)}${rest}`;
}
