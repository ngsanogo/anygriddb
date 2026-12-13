/**
 * Why a single sign-on failed at the provider's end, as a code a person and
 * an administrator can act on. The server's log keeps the provider's own
 * code beside it, and never its sentence, which may quote the person.
 */
import { AppError, type ErrorCode } from "@anygriddb/core";
import { SamlStatusError } from "@node-saml/node-saml";
import * as oidc from "openid-client";

/**
 * What a provider says when it sends the browser back with an `error`
 * (RFC 6749 4.1.2.1, OpenID Connect Core 3.1.2.6): the person or their
 * organization said no, the provider is in trouble, or else it refuses how
 * this application asked.
 */
const ANSWERED: Record<string, ErrorCode> = {
  access_denied: "sso_cancelled",
  account_selection_required: "sso_cancelled",
  consent_required: "sso_cancelled",
  interaction_required: "sso_cancelled",
  login_required: "sso_cancelled",
  server_error: "sso_unavailable",
  temporarily_unavailable: "sso_unavailable",
};

/** A cause that carries the provider's own code to the log. */
function saying(code: string, cause?: unknown): Error {
  return Object.assign(new Error("the provider refused", { cause }), { code });
}

/** The refusal of a sign-in the provider sent back with an error. */
export function oidcAnswered(error: string): AppError {
  const code = Object.hasOwn(ANSWERED, error) ? ANSWERED[error] : undefined;
  return new AppError(code ?? "sso_client_refused", { cause: saying(error) });
}

/** What openid-client says of a call that was cut. */
const CUT = new Set<unknown>(["OAUTH_TIMEOUT", "OAUTH_ABORT"]);

/** Whether a provider's answer says the fault is its own, for now. */
function inTrouble(cause: unknown): boolean {
  return cause instanceof Response && cause.status >= 500;
}

/**
 * What failed while the provider was asked: it did not answer, it refused
 * this application, or what it answered does not hold. openid-client gives
 * no code to what the network threw.
 */
export function oidcFailure(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const told = (code: ErrorCode, cause = error) =>
    new AppError(code, { cause });
  if (error instanceof oidc.ResponseBodyError) {
    return told(
      error.status >= 500 ? "sso_unavailable" : "sso_client_refused",
      saying(error.error, error),
    );
  }
  if (error instanceof oidc.WWWAuthenticateChallengeError) {
    return told("sso_client_refused");
  }
  if (
    error instanceof oidc.ClientError &&
    (error.code === undefined || CUT.has(error.code) || inTrouble(error.cause))
  ) {
    return told("sso_unavailable");
  }
  return told("sso_answer_invalid");
}

/**
 * The same of a SAML response: a status other than success is the
 * provider's own refusal, and anything else is a response that does not
 * hold (its signature, its audience, its dates).
 */
export function samlFailure(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const told = (code: ErrorCode) => new AppError(code, { cause: error });
  if (!(error instanceof SamlStatusError)) return told("sso_answer_invalid");
  return told(
    /:status:(?:AuthnFailed|RequestDenied|NoPassive|UnknownPrincipal)"/.test(
      error.xmlStatus,
    )
      ? "sso_cancelled"
      : "sso_client_refused",
  );
}
