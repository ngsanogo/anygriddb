/**
 * @license MIT
 * Copyright (c) 2026 Issa Sanogo
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 *
 * OAuth2 credential n8n shows for AnyGridDB. It extends n8n's generic OAuth2
 * credential, which n8n provides (peer of n8n-workflow). AnyGridDB does not
 * install that package. The grant is an authorization code with PKCE (S256).
 * The client secret goes in the header (Basic), not also in the body.
 */

"use strict";

class AnyGridDbOAuth2Api {
  constructor() {
    this.name = "anyGridDbOAuth2Api";
    this.extends = ["oAuth2Api"];
    this.displayName = "AnyGridDB OAuth2 API";
    this.properties = [
      {
        displayName: "Instance URL",
        name: "instanceUrl",
        type: "string",
        default: "",
        required: true,
        placeholder: "https://grid.example.org",
        description:
          "The instance origin, with no path. Copy the authorize URL, the token URL, the client id, and the secret from Administration. The grant uses PKCE (S256). Send the client secret in the header only.",
      },
      {
        displayName: "Grant Type",
        name: "grantType",
        type: "hidden",
        default: "authorizationCode",
      },
      {
        displayName: "Authentication",
        name: "authentication",
        type: "hidden",
        default: "header",
      },
      {
        displayName: "Scope",
        name: "scope",
        type: "hidden",
        default: "",
      },
    ];
  }
}

module.exports = { AnyGridDbOAuth2Api };
