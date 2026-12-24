import type { Database } from "@tableurdb/db";
import type { SignOnProvider } from "../auth/sign-on-provider.js";
import { resolveGithub } from "./github.js";
import { resolveOidc } from "./oidc.js";
import { resolveSaml } from "./saml.js";

/** The providers set up here, by the environment or by Administration. */
export async function liveProviders(
  db: Database,
  env: Parameters<typeof resolveOidc>[1] & Parameters<typeof resolveSaml>[1],
): Promise<ReadonlySet<SignOnProvider>> {
  const [oidc, saml, github] = await Promise.all([
    resolveOidc(db, env),
    resolveSaml(db, env),
    resolveGithub(db, env),
  ]);
  const live = new Set<SignOnProvider>();
  if (oidc.config) live.add("oidc");
  if (saml.config) live.add("saml");
  if (github) live.add("github");
  return live;
}
