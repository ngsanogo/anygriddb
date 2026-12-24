/**
 * Who a GitHub sign-in is for (ADR 0230): the account's number, which lasts
 * when its name changes, its main address once verified there, and its place
 * in the organization this instance asks for.
 */
import { AppError, type ErrorCode } from "@tableurdb/core";
import { z } from "zod";
import {
  askGithub,
  GITHUB,
  redeemGithubCode,
  type GithubConfig,
} from "../integrations/github.js";

/** Where the browser goes to sign in, and what it is asked to allow. */
export function githubAuthorizeUrl(
  config: GithubConfig,
  request: { state: string; challenge: string; again: boolean },
): string {
  const url = new URL(`${GITHUB}/login/oauth/authorize`);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.callbackUrl,
    // Reading, and only of the person: their profile, their addresses, and
    // the organizations they belong to when one is asked.
    scope: [
      "read:user",
      "user:email",
      ...(config.organization ? ["read:org"] : []),
    ].join(" "),
    state: request.state,
    code_challenge: request.challenge,
    code_challenge_method: "S256",
    ...(request.again ? { prompt: "select_account" } : {}),
  }).toString();
  return url.href;
}

/** What GitHub says of a code it does not trade, as a code to act on. */
const REDEEM_REFUSALS: Record<string, ErrorCode> = {
  incorrect_client_credentials: "sso_client_refused",
  redirect_uri_mismatch: "sso_client_refused",
  unverified_user_email: "github_address_unverified",
};

const tokenSchema = z.object({ access_token: z.string().min(1) });
const refusalSchema = z.object({ error: z.string() });
const accountSchema = z.object({
  id: z.int().positive(),
  login: z.string(),
  name: z.string().nullish(),
  two_factor_authentication: z.boolean().optional(),
});
const addressesSchema = z.array(
  z.object({ email: z.string(), primary: z.boolean(), verified: z.boolean() }),
);
const membershipSchema = z.object({
  state: z.string(),
  organization: z.object({ id: z.int().positive() }),
});

/** An answer, once it is one: GitHub silent or in trouble is said so. */
async function answered(asked: Promise<Response>): Promise<Response> {
  const response = await asked.catch((error: unknown) => {
    throw new AppError("sso_unavailable", { cause: error });
  });
  if (response.status >= 500 || response.status === 429) {
    throw new AppError("sso_unavailable");
  }
  return response;
}

async function read<T>(schema: z.ZodType<T>, response: Response): Promise<T> {
  const body: unknown = response.ok
    ? await response.json().catch(() => null)
    : null;
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new AppError("sso_answer_invalid");
  return parsed.data;
}

async function redeem(
  config: GithubConfig,
  grant: { code: string; verifier: string },
  reach?: typeof fetch,
): Promise<string> {
  const response = await answered(redeemGithubCode(config, grant, reach));
  // An application GitHub does not know is answered by a bare 4xx; every
  // other refusal comes as a 200 that carries an `error`.
  if (!response.ok) throw new AppError("sso_client_refused");
  const body: unknown = await response.json().catch(() => null);
  const refused = refusalSchema.safeParse(body);
  if (refused.success) {
    const { error } = refused.data;
    throw new AppError(
      Object.hasOwn(REDEEM_REFUSALS, error)
        ? (REDEEM_REFUSALS[error] ?? "sso_answer_invalid")
        : "sso_answer_invalid",
      { cause: Object.assign(new Error("GitHub refused"), { code: error }) },
    );
  }
  const token = tokenSchema.safeParse(body);
  if (!token.success) throw new AppError("sso_answer_invalid");
  return token.data.access_token;
}

export type GithubPerson = {
  subject: string;
  /** The main address, only when GitHub says it is verified. */
  email: string | null;
  name: string;
  /** GitHub says this account asks for a password alone. */
  oneFactor: boolean;
};

/**
 * The person a code was given for. The organization is asked at every
 * sign-in, bound account or not: who left it no longer comes in.
 */
export async function githubPerson(
  config: GithubConfig,
  grant: { code: string; verifier: string },
  reach?: typeof fetch,
): Promise<GithubPerson> {
  const bearer = `Bearer ${await redeem(config, grant, reach)}`;
  const ask = (path: string) =>
    answered(askGithub(path, bearer, { fetch: reach }));
  const { organization } = config;
  const [account, addresses, membership] = await Promise.all([
    ask("/user").then((response) => read(accountSchema, response)),
    ask("/user/emails?per_page=100"),
    organization
      ? ask(`/user/memberships/orgs/${encodeURIComponent(organization.login)}`)
      : null,
  ]);
  if (organization && membership) {
    // 404: not a member. 403: the organization has not approved this
    // application, or the person did not let it read where they belong.
    if (membership.status === 404 || membership.status === 403) {
      throw new AppError("github_not_member");
    }
    const place = await read(membershipSchema, membership);
    if (
      place.state !== "active" ||
      String(place.organization.id) !== organization.id
    ) {
      throw new AppError("github_not_member");
    }
  }
  // A person may take a permission off before accepting: no address then,
  // which only a first sign-in needs.
  const main = addresses.ok
    ? (await read(addressesSchema, addresses)).find((item) => item.primary)
    : undefined;
  return {
    subject: String(account.id),
    email: main?.verified ? main.email : null,
    name: account.name?.trim() ? account.name : account.login,
    oneFactor: account.two_factor_authentication === false,
  };
}
