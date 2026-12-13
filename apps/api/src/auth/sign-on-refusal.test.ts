import { AppError } from "@anygriddb/core";
import { SamlStatusError } from "@node-saml/node-saml";
import * as oidc from "openid-client";
import { describe, expect, it } from "vitest";
import { loggedError } from "../logged-error.js";
import { oidcAnswered, oidcFailure, samlFailure } from "./sign-on-refusal.js";

describe("oidcAnswered", () => {
  it("tells a person's no from a provider in trouble and from a refused application", () => {
    expect(oidcAnswered("access_denied").code).toBe("sso_cancelled");
    expect(oidcAnswered("login_required").code).toBe("sso_cancelled");
    expect(oidcAnswered("temporarily_unavailable").code).toBe(
      "sso_unavailable",
    );
    expect(oidcAnswered("server_error").code).toBe("sso_unavailable");
    expect(oidcAnswered("unauthorized_client").code).toBe("sso_client_refused");
  });

  it("takes a word it does not know, or an object's own, as a refusal", () => {
    expect(oidcAnswered("no_such_error").code).toBe("sso_client_refused");
    expect(oidcAnswered("constructor").code).toBe("sso_client_refused");
  });

  it("gives the log the provider's code, and nothing that is not one", () => {
    expect(loggedError(oidcAnswered("invalid_scope")).cause?.code).toBe(
      "invalid_scope",
    );
    expect(
      loggedError(oidcAnswered("ada@example.org is unknown")).cause?.code,
    ).toBeUndefined();
  });
});

/** What openid-client throws of `call`, its answers being `answer`'s. */
async function failing(answer: () => Promise<Response>): Promise<unknown> {
  const issuer = "https://login.example.org";
  const config = new oidc.Configuration(
    {
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
    },
    "grid",
    "a made-up secret",
  );
  config[oidc.customFetch] = answer;
  return oidc
    .authorizationCodeGrant(
      config,
      new URL("https://grid.example.org/auth/oidc/callback?code=c"),
      { pkceCodeVerifier: "v".repeat(43), idTokenExpected: true },
    )
    .then(
      () => undefined,
      (error: unknown) => error,
    );
}

const answering =
  (status: number, body: unknown, headers = {}) =>
  () =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json", ...headers },
      }),
    );

describe("oidcFailure", () => {
  it("says the provider refuses this application, and keeps its code", async () => {
    const refused = oidcFailure(
      await failing(answering(401, { error: "invalid_client" })),
    );
    expect(refused.code).toBe("sso_client_refused");
    expect(loggedError(refused).cause?.code).toBe("invalid_client");
    const challenged = oidcFailure(
      await failing(
        answering(401, {}, { "www-authenticate": 'Basic realm="clients"' }),
      ),
    );
    expect(challenged.code).toBe("sso_client_refused");
  });

  it("says the provider is away: cut, unreachable, or in trouble", async () => {
    for (const answer of [
      () =>
        Promise.reject(
          Object.assign(new Error("connect"), { code: "ECONNREFUSED" }),
        ),
      () => Promise.reject(new DOMException("late", "TimeoutError")),
      answering(502, {}),
      answering(503, { error: "temporarily_unavailable" }),
    ]) {
      expect(oidcFailure(await failing(answer)).code).toBe("sso_unavailable");
    }
  });

  it("says an answer that does not hold is not valid", async () => {
    for (const answer of [
      answering(200, { access_token: "at", token_type: "Bearer" }),
      answering(200, "not an answer"),
      answering(404, {}),
    ]) {
      expect(oidcFailure(await failing(answer)).code).toBe(
        "sso_answer_invalid",
      );
    }
    expect(oidcFailure(new Error("any other")).code).toBe("sso_answer_invalid");
  });

  it("keeps a refusal already named", () => {
    const named = new AppError("challenge_expired");
    expect(oidcFailure(named)).toBe(named);
    expect(samlFailure(named)).toBe(named);
  });
});

describe("samlFailure", () => {
  const status = (code: string) =>
    new SamlStatusError(
      "refused",
      `<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Responder"><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:${code}"/></samlp:StatusCode></samlp:Status>`,
    );

  it("tells a person's no from a refused application", () => {
    expect(samlFailure(status("AuthnFailed")).code).toBe("sso_cancelled");
    expect(samlFailure(status("RequestDenied")).code).toBe("sso_cancelled");
    expect(samlFailure(status("RequestUnsupported")).code).toBe(
      "sso_client_refused",
    );
  });

  it("says a response that does not hold is not valid", () => {
    expect(samlFailure(new Error("Invalid signature")).code).toBe(
      "sso_answer_invalid",
    );
  });
});
