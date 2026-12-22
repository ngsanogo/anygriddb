// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Issa Sanogo
"use strict";

const { deliveryRefusal } = require("../../lib/signature.js");

const CREDENTIAL = "tableurDbWebhookApi";

const EVENTS = [
  { name: "Row Created", value: "insert" },
  { name: "Row Updated", value: "update" },
  { name: "Row Deleted", value: "delete" },
  { name: "Row Status Changed", value: "status" },
  { name: "Rows Imported", value: "import" },
];

/**
 * Starts a workflow when a TableurDB webhook delivers a change. The
 * webhook is made in TableurDB, under the table's Webhooks, with this
 * node's production URL; a delivery it did not sign is refused.
 */
class TableurDbTrigger {
  constructor() {
    this.description = {
      displayName: "TableurDB Trigger",
      name: "tableurDbTrigger",
      icon: "file:tableurdb.svg",
      group: ["trigger"],
      version: 1,
      subtitle: '={{$parameter["events"].join(", ")}}',
      description: "Starts the workflow when rows of a TableurDB table change",
      defaults: { name: "TableurDB Trigger" },
      inputs: [],
      outputs: ["main"],
      credentials: [{ name: CREDENTIAL, required: true }],
      webhooks: [
        {
          name: "default",
          httpMethod: "POST",
          responseMode: "onReceived",
          path: "webhook",
        },
      ],
      properties: [
        {
          displayName:
            "In TableurDB, under the table's Webhooks, make a webhook to this node's production URL, then put the secret it shows in the credential",
          name: "notice",
          type: "notice",
          default: "",
        },
        {
          displayName: "Events",
          name: "events",
          type: "multiOptions",
          options: EVENTS,
          default: ["insert"],
          required: true,
          description:
            "The changes that start the workflow. The webhook sends the events chosen there; the others are answered and left.",
        },
      ],
    };
  }

  async webhook() {
    const request = this.getRequestObject();
    const credentials = await this.getCredentials(CREDENTIAL);
    const refusal = deliveryRefusal({
      secret: credentials.secret,
      id: headerOf(request, "webhook-id"),
      timestamp: headerOf(request, "webhook-timestamp"),
      signature: headerOf(request, "webhook-signature"),
      body: request.rawBody ?? "",
    });
    if (refusal !== null) {
      this.getResponseObject().status(401).json({ error: "unsigned" });
      return { noWebhookResponse: true };
    }
    const body = this.getBodyData();
    const events = this.getNodeParameter("events", []);
    if (!Array.isArray(events) || !events.includes(body.event)) {
      return { webhookResponse: { received: true } };
    }
    return { workflowData: [this.helpers.returnJsonArray(body)] };
  }
}

function headerOf(request, name) {
  const value = request.headers?.[name];
  return Array.isArray(value) ? value[0] : value;
}

module.exports = { TableurDbTrigger };
