/**
 * @license MIT
 * Copyright (c) 2026 Issa Sanogo
 *
 * A publisher wraps this definition with the Zapier platform tooling, which
 * this repository does not install and does not run. Copy `authentication`,
 * `creates`, `searches`, and `triggers` into the app that tooling generates.
 * Set its OAuth2 config with `enablePkce: true`. AnyGridDB requires the
 * S256 challenge and the verifier. The platform adds `code_challenge` and
 * `code_verifier` when PKCE is on, so this definition does not also write them.
 *
 * The person types the instance origin, such as https://grid.example.org,
 * with no path. Register the redirect URI the platform shows on the OAuth
 * client in AnyGridDB Administration. Nothing here registers an application
 * on Zapier.
 *
 * The token request sends the client id and secret in the body
 * (client_secret_post), not also in the Authorization header: the instance
 * refuses a secret sent both ways. API calls send Authorization: Bearer.
 * A list's JSON is `{ records, total, totalEstimated, offset, next }`; the
 * publisher returns the `records` array. A create sends
 * `{ records: [{ fields }] }` and the answer is `{ records: [{ id }] }`.
 * The trigger is a webhook the publisher exposes: paste its URL into the
 * base, under Webhooks, for the insert event. There is no call that
 * registers that webhook.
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
 */

"use strict";

const authentication = {
  type: "oauth2",
  test: {
    method: "GET",
    url: "{{bundle.authData.instance}}/api/v1/bases",
    headers: {
      Authorization: "Bearer {{bundle.authData.access_token}}",
    },
  },
  connectionLabel: "{{bundle.authData.instance}}",
  fields: [
    {
      key: "instance",
      label: "Instance",
      type: "string",
      required: true,
      helpText:
        "The instance origin, such as https://grid.example.org, with no path.",
    },
  ],
  oauth2Config: {
    enablePkce: true,
    autoRefresh: true,
    authorizeUrl: {
      method: "GET",
      url: "{{bundle.authData.instance}}/oauth/authorize",
      params: {
        client_id: "{{process.env.CLIENT_ID}}",
        redirect_uri: "{{bundle.inputData.redirect_uri}}",
        response_type: "code",
        state: "{{bundle.inputData.state}}",
      },
    },
    getAccessToken: {
      method: "POST",
      url: "{{bundle.authData.instance}}/oauth/token",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
      body: {
        grant_type: "authorization_code",
        code: "{{bundle.inputData.code}}",
        redirect_uri: "{{bundle.inputData.redirect_uri}}",
        client_id: "{{process.env.CLIENT_ID}}",
        client_secret: "{{process.env.CLIENT_SECRET}}",
      },
    },
    refreshAccessToken: {
      method: "POST",
      url: "{{bundle.authData.instance}}/oauth/token",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
      body: {
        grant_type: "refresh_token",
        refresh_token: "{{bundle.authData.refresh_token}}",
        client_id: "{{process.env.CLIENT_ID}}",
        client_secret: "{{process.env.CLIENT_SECRET}}",
      },
    },
  },
};

const createRecord = {
  key: "create_record",
  noun: "Record",
  display: {
    label: "Create Record",
    description: "Creates a record in a table.",
  },
  operation: {
    inputFields: [
      { key: "table_id", label: "Table id", type: "string", required: true },
      {
        key: "fields",
        label: "Fields",
        dict: true,
        required: true,
        helpText: "Field names and values. Sent as records: [{ fields }].",
      },
    ],
    perform: {
      method: "POST",
      url: "{{bundle.authData.instance}}/api/v1/tables/{{bundle.inputData.table_id}}/records",
      headers: {
        Authorization: "Bearer {{bundle.authData.access_token}}",
        "content-type": "application/json",
      },
      body: {
        records: [{ fields: "{{bundle.inputData.fields}}" }],
      },
    },
    sample: {
      records: [{ id: "018f1a2b-3c4d-7e5f-8a9b-0c1d2e3f4a5b" }],
    },
  },
};

const findRecords = {
  key: "find_records",
  noun: "Record",
  display: {
    label: "Find Records",
    description: "Lists records of a table. The publisher returns records.",
  },
  operation: {
    inputFields: [
      { key: "table_id", label: "Table id", type: "string", required: true },
      {
        key: "search",
        label: "Search",
        type: "string",
        required: false,
        helpText: "Words to find in the fields that hold text.",
      },
      {
        key: "limit",
        label: "Limit",
        type: "integer",
        required: false,
        helpText: "Records on the page, from 1 to 1000. 100 when omitted.",
      },
    ],
    perform: async (z, bundle) => {
      const params = {};
      const limit = bundle.inputData.limit;
      const search = bundle.inputData.search;
      if (
        limit !== undefined &&
        limit !== null &&
        String(limit).trim() !== ""
      ) {
        params.limit = limit;
      }
      if (typeof search === "string" && search.trim() !== "") {
        params.search = search.trim();
      }
      const response = await z.request({
        method: "GET",
        url: `${bundle.authData.instance}/api/v1/tables/${encodeURIComponent(bundle.inputData.table_id)}/records`,
        params,
        headers: {
          Authorization: `Bearer ${bundle.authData.access_token}`,
        },
      });
      const body = response.data ?? response.json;
      return Array.isArray(body?.records) ? body.records : [];
    },
    sample: {
      id: "018f1a2b-3c4d-7e5f-8a9b-0c1d2e3f4a5b",
      createdTime: "2026-12-14T09:30:00.000Z",
      lastModifiedTime: "2026-12-14T09:30:00.000Z",
      status: null,
      fields: { title: "Example" },
    },
  },
};

const rowCreated = {
  key: "row_created",
  noun: "Row",
  display: {
    label: "Row Created",
    description:
      "Starts when AnyGridDB delivers a webhook whose event is insert. Paste the hook URL into the base, under Webhooks. The publisher returns the body only when event is insert.",
  },
  operation: {
    type: "hook",
    event: "insert",
    performList: {
      method: "GET",
      url: "{{bundle.authData.instance}}/api/v1/tables/{{bundle.inputData.table_id}}/records",
      params: { limit: "1" },
      headers: {
        Authorization: "Bearer {{bundle.authData.access_token}}",
      },
      outputKey: "records",
    },
    sample: {
      id: "0f8a4c52-6d1e-4b7a-9c3f-2b1d5e6f7a80",
      event: "insert",
      occurredAt: "2026-12-14T09:30:00.000Z",
      table: {
        id: "018f1a2b-3c4d-7e5f-8a9b-0c1d2e3f4a5b",
        name: "Orders",
      },
      rowId: "018f1a2b-3c4d-7e5f-8a9b-0c1d2e3f4a5c",
      changed: null,
      source: "web",
      row: {
        id: "018f1a2b-3c4d-7e5f-8a9b-0c1d2e3f4a5c",
        status: null,
        fields: { title: "Example" },
      },
    },
  },
};

module.exports = {
  authentication,
  creates: { create_record: createRecord },
  searches: { find_records: findRecords },
  triggers: { row_created: rowCreated },
};
