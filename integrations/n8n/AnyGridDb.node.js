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
 * Loaded by n8n. AnyGridDB does not install n8n-workflow: n8n injects
 * `this.helpers` when it runs the node. List and create call the REST API
 * with the OAuth2 access token. The trigger accepts the webhook AnyGridDB
 * already sends for a created row (event `insert`).
 */

"use strict";

const CREDENTIAL = "anyGridDbOAuth2Api";

class AnyGridDb {
  constructor() {
    this.description = {
      displayName: "AnyGridDB",
      name: "anyGridDb",
      group: ["transform"],
      version: 1,
      description:
        "List records or create a record on an AnyGridDB instance, with OAuth2.",
      defaults: { name: "AnyGridDB" },
      inputs: ["main"],
      outputs: ["main"],
      credentials: [{ name: CREDENTIAL, required: true }],
      properties: [
        {
          displayName: "Operation",
          name: "operation",
          type: "options",
          noDataExpression: true,
          options: [
            {
              name: "List records",
              value: "list",
              action: "List records",
            },
            {
              name: "Create a record",
              value: "create",
              action: "Create a record",
            },
          ],
          default: "list",
        },
        {
          displayName: "Table ID",
          name: "tableId",
          type: "string",
          default: "",
          required: true,
        },
        {
          displayName: "Limit",
          name: "limit",
          type: "number",
          typeOptions: { minValue: 1, maxValue: 1000 },
          default: 100,
          displayOptions: { show: { operation: ["list"] } },
          description: "Records on the page, from 1 to 1000.",
        },
        {
          displayName: "Fields",
          name: "fields",
          type: "json",
          default: "{}",
          required: true,
          displayOptions: { show: { operation: ["create"] } },
          description:
            "Field names and values. Sent as { records: [{ fields }] }.",
        },
      ],
    };
  }

  async execute() {
    const items = this.getInputData();
    const credentials = await this.getCredentials(CREDENTIAL);
    const origin = instanceOrigin(credentials);
    const out = [];
    for (let index = 0; index < items.length; index += 1) {
      const operation = this.getNodeParameter("operation", index);
      const tableId = this.getNodeParameter("tableId", index);
      if (typeof tableId !== "string" || tableId.trim() === "") {
        throw new Error("Give the table id.");
      }
      const path = `/api/v1/tables/${encodeURIComponent(tableId.trim())}/records`;
      if (operation === "list") {
        const page = await request(this, origin, "GET", path, {
          qs: { limit: wholeLimit(this.getNodeParameter("limit", index)) },
        });
        for (const record of recordsOf(page)) {
          out.push({ json: record, pairedItem: { item: index } });
        }
      } else if (operation === "create") {
        const created = await request(this, origin, "POST", path, {
          body: {
            records: [
              { fields: plainFields(this.getNodeParameter("fields", index)) },
            ],
          },
        });
        for (const record of recordsOf(created)) {
          out.push({ json: record, pairedItem: { item: index } });
        }
      } else {
        throw new Error("Unknown operation.");
      }
    }
    return [out];
  }
}

class AnyGridDbTrigger {
  constructor() {
    this.description = {
      displayName: "AnyGridDB Trigger",
      name: "anyGridDbTrigger",
      group: ["trigger"],
      version: 1,
      description:
        "Starts when AnyGridDB delivers a webhook whose event is insert (a row was created). Register the URL n8n shows in the base, under Webhooks.",
      defaults: { name: "AnyGridDB Trigger" },
      inputs: [],
      outputs: ["main"],
      webhooks: [
        {
          name: "default",
          httpMethod: "POST",
          responseMode: "onReceived",
          path: "row-created",
        },
      ],
      properties: [
        {
          displayName: "Table ID",
          name: "tableId",
          type: "string",
          default: "",
          description:
            "Optional. When set, only a delivery for this table starts the workflow.",
        },
      ],
    };
  }

  async webhook() {
    const body = postedBody(this);
    const tableId = this.getNodeParameter("tableId", 0);
    if (!isCreatedRow(body, tableId)) return { workflowData: [[]] };
    return { workflowData: [this.helpers.returnJsonArray(body)] };
  }
}

function instanceOrigin(credentials) {
  const raw = String(
    credentials.instanceUrl || credentials.accessTokenUrl || "",
  ).trim();
  let url;
  try {
    url = new URL(raw);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new Error("Give the instance URL, such as https://grid.example.org.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("The instance URL starts with https:// or http://.");
  }
  if (url.username !== "" || url.password !== "") {
    throw new Error("The instance URL holds no account.");
  }
  return url.origin;
}

function wholeLimit(value) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
    throw new Error("Limit is a whole number from 1 to 1000.");
  }
  return parsed;
}

function plainFields(value) {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Fields is an object of field names to values.");
  }
  return parsed;
}

function recordsOf(body) {
  if (!body || typeof body !== "object" || !Array.isArray(body.records)) {
    throw new Error("The instance did not return records.");
  }
  return body.records;
}

function request(node, origin, method, path, extra) {
  return node.helpers.httpRequestWithAuthentication.call(node, CREDENTIAL, {
    method,
    url: `${origin}${path}`,
    json: true,
    headers: { accept: "application/json" },
    ...extra,
  });
}

function postedBody(node) {
  if (typeof node.getBodyData === "function") return node.getBodyData();
  const requestObject =
    typeof node.getRequestObject === "function"
      ? node.getRequestObject()
      : undefined;
  return requestObject ? requestObject.body : undefined;
}

function isCreatedRow(body, tableId) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  if (body.event !== "insert") return false;
  if (typeof tableId === "string" && tableId.trim() !== "") {
    const table = body.table;
    if (!table || table.id !== tableId.trim()) return false;
  }
  return true;
}

module.exports = { AnyGridDb, AnyGridDbTrigger };
