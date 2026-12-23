/**
 * The bearer tokens an identity provider provisions with (ADR 0038): an
 * administrator makes one, for as long as the policy lets a token live.
 */
import { labelSchema } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { z } from "zod";
import {
  administratorTokenOf,
  listAdministratorTokens,
  makeAdministratorToken,
  revokeAdministratorToken,
} from "../auth/administrator-tokens.js";
import { readGateSettings } from "../settings.js";

export const createScimTokenInputSchema = z.object({ name: labelSchema });
export const revokeScimTokenInputSchema = z.object({ tokenId: z.uuid() });

export async function createScimToken(
  db: Database,
  actorId: string,
  name: string,
): Promise<{ id: string; token: string }> {
  const { tokenMaxDays } = await readGateSettings(db);
  const { id, token } = await makeAdministratorToken(db, actorId, {
    kind: "scim_token",
    name,
    days: tokenMaxDays,
  });
  return { id, token };
}

/** Every token not revoked, whoever made it. */
export async function listScimTokens(db: Database) {
  const tokens = await listAdministratorTokens(db, "scim_token");
  return tokens.map(({ permissions: _, ...token }) => token);
}

export function revokeScimToken(
  db: Database,
  actorId: string,
  tokenId: string,
): Promise<void> {
  return revokeAdministratorToken(db, actorId, "scim_token", tokenId);
}

/** Who a provisioning request acts as: null for anything but such a token. */
export async function scimActor(
  db: Database,
  authorization: string | undefined,
): Promise<string | null> {
  const token = await administratorTokenOf(db, "scim_token", authorization);
  return token && token.authorId;
}
