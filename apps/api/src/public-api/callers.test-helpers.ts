/**
 * Who calls the public API in an integration test, and what it is given
 * to answer with.
 */
import { randomBytes } from "node:crypto";
import type { Database } from "@tableurdb/db";
import { keyRing } from "../auth/key-ring.js";
import type { Actor, PublicApiDeps } from "./types.js";

/** An account of the name given, with no role yet. */
export async function accountActor(
  db: Database,
  name: string,
  suffix: string,
): Promise<Actor> {
  const email = `${name.toLowerCase()}-${suffix}@example.org`;
  const { id } = await db
    .insertInto("users")
    .values({ email, displayName: name })
    .returning("id")
    .executeTakeFirstOrThrow();
  return {
    user: {
      id,
      email,
      displayName: name,
      isAdmin: false,
      isSupport: false,
      isAuditor: false,
      instanceRoles: [],
    },
    bindings: [],
  };
}

/** What an operation needs beside its caller: nothing is told, nothing logged. */
export function quietDeps(db: Database): PublicApiDeps {
  return {
    db,
    bus: { publish: () => Promise.resolve() } as never,
    publicUrl: "https://grid.example.org",
    keys: keyRing(randomBytes(32)),
    log: () => undefined,
  };
}
