// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Issa Sanogo
"use strict";

/** The instance's address as typed, its trailing slashes taken off. */
const TYPED = '$self["instanceUrl"].trim().replace(new RegExp("/+$"), "")';

/**
 * An origin as the nodes take one (`instanceOrigin`): HTTPS, or HTTP on
 * the machine's own loopback, with no account, path or query.
 */
const AN_ORIGIN =
  'new RegExp("^(https://[^/?#@\\\\s\\\\u005c]+|http://(localhost|127[.]0[.]0[.]1|\\\\[::1\\\\])(:[0-9]+)?)$", "i")';

/**
 * Where the sign-in goes for an address typed otherwise: a name that never
 * resolves, so that neither the code nor the client's secret leaves n8n.
 */
const NOWHERE = "https://instance-url-must-start-with-https.invalid";

const ORIGIN = `(${AN_ORIGIN}.test(${TYPED}) ? ${TYPED} : "${NOWHERE}")`;

/**
 * Signs n8n in to an AnyGridDB instance (OAuth 2.1, ADR 0094): an
 * authorization code with PKCE (S256), the client's secret in a Basic
 * header. Its client id and secret are those Administration shows once.
 */
class AnyGridDbOAuth2Api {
  constructor() {
    this.name = "anyGridDbOAuth2Api";
    this.extends = ["oAuth2Api"];
    this.displayName = "AnyGridDB OAuth2 API";
    this.documentationUrl =
      "https://github.com/ngsanogo/anygriddb/blob/main/integrations/README.md";
    this.properties = [
      {
        displayName: "Instance URL",
        name: "instanceUrl",
        type: "string",
        default: "",
        required: true,
        placeholder: "https://grid.example.org",
        description:
          "The address people open, with no path. In AnyGridDB, Administration, Applications, register this credential's OAuth Redirect URL, then copy the client ID and the secret here.",
      },
      {
        displayName: "Grant Type",
        name: "grantType",
        type: "hidden",
        default: "pkce",
      },
      {
        displayName: "Authorization URL",
        name: "authUrl",
        type: "hidden",
        default: `={{${ORIGIN}}}/oauth/authorize`,
        required: true,
      },
      {
        displayName: "Access Token URL",
        name: "accessTokenUrl",
        type: "hidden",
        default: `={{${ORIGIN}}}/oauth/token`,
        required: true,
      },
      {
        displayName: "Scope",
        name: "scope",
        type: "hidden",
        default: "",
      },
      {
        displayName: "Auth URI Query Parameters",
        name: "authQueryParameters",
        type: "hidden",
        default: "",
      },
      {
        displayName: "Authentication",
        name: "authentication",
        type: "hidden",
        default: "header",
      },
    ];
  }
}

module.exports = { AnyGridDbOAuth2Api };
