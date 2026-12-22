/**
 * The tokens of the administration API (ADR 0086). An administrator makes
 * one, with the proof Administration asks for a change, for the scopes it
 * names. It shows once, only its SHA-256 is kept, and it works while its
 * maker is an active administrator, for as long as the policy lets a token
 * live. The tokens people hold for their bases (`tdb_…`) never open
 * Administration, and these open nothing else.
 */
import { labelSchema } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { z } from "zod";
import { readGateSettings } from "../settings.js";
import {
  administratorTokenOf,
  listAdministratorTokens,
  makeAdministratorToken,
  revokeAdministratorToken,
} from "./administrator-tokens.js";
import { tokenDays } from "./tokens.js";

/**
 * What a token may do, each named when it is made:
 * - `accounts`: list the accounts, and make one, which is never an
 *   administrator and has no role on a base;
 * - `invitations`: list the invitations that wait;
 * - `settings`: read the instance's settings, and change the ones an
 *   operator's script has cause to (`API_SETTING_KEYS`).
 */
export const ADMIN_SCOPES = ["accounts", "invitations", "settings"] as const;
export type AdminScope = (typeof ADMIN_SCOPES)[number];

export const createAdminTokenInputSchema = z
  .object({
    name: labelSchema,
    scopes: z
      .array(z.enum(ADMIN_SCOPES))
      .min(1)
      .max(ADMIN_SCOPES.length)
      .refine((scopes) => new Set(scopes).size === scopes.length),
    /** How long it lives, within the policy's longest. */
    days: z.int().min(1).max(365).optional(),
  })
  .strict();
export const revokeAdminTokenInputSchema = z.object({ tokenId: z.uuid() });

/** The scopes a stored list names, in the order the product names them. */
function scopesOf(value: unknown): AdminScope[] {
  const named: readonly unknown[] = Array.isArray(value) ? value : [];
  return ADMIN_SCOPES.filter((scope) => named.includes(scope));
}

export async function createAdminToken(
  db: Database,
  actorId: string,
  input: z.infer<typeof createAdminTokenInputSchema>,
): Promise<{ id: string; token: string; expiresAt: string }> {
  const made = await makeAdministratorToken(db, actorId, {
    kind: "admin_token",
    name: input.name,
    days: tokenDays(input.days, await readGateSettings(db)),
    permissions: scopesOf(input.scopes),
  });
  return { ...made, expiresAt: made.expiresAt.toISOString() };
}

/** Every token not revoked, whoever made it. */
export async function listAdminTokens(db: Database) {
  const tokens = await listAdministratorTokens(db, "admin_token");
  return tokens.map(({ permissions, ...token }) => ({
    ...token,
    scopes: scopesOf(permissions),
  }));
}

export function revokeAdminToken(
  db: Database,
  actorId: string,
  tokenId: string,
): Promise<void> {
  return revokeAdministratorToken(db, actorId, "admin_token", tokenId);
}

export type AdminTokenActor = {
  tokenId: string;
  scopes: readonly AdminScope[];
  /** The active administrator who made the token: what it does is theirs. */
  maker: { id: string; displayName: string };
};

/**
 * Who a request to the administration API acts as: the active
 * administrator who made its token. Null for anything else.
 */
export async function adminTokenActor(
  db: Database,
  authorization: string | undefined,
): Promise<AdminTokenActor | null> {
  const token = await administratorTokenOf(db, "admin_token", authorization);
  return (
    token && {
      tokenId: token.id,
      scopes: scopesOf(token.permissions),
      maker: { id: token.authorId, displayName: token.displayName },
    }
  );
}
