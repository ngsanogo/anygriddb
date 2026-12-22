// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Issa Sanogo
"use strict";

/**
 * The secret a TableurDB webhook signs its deliveries with, shown once
 * when the webhook is made. The trigger refuses a delivery it did not sign.
 */
class TableurDbWebhookApi {
  constructor() {
    this.name = "tableurDbWebhookApi";
    this.displayName = "TableurDB Webhook Secret";
    this.documentationUrl =
      "https://github.com/tableurdb/tableurdb/blob/main/integrations/README.md";
    this.properties = [
      {
        displayName: "Signing Secret",
        name: "secret",
        type: "string",
        typeOptions: { password: true },
        default: "",
        required: true,
        placeholder: "whsec_…",
        description:
          "The secret TableurDB showed when the webhook was made, under the table's Webhooks.",
      },
    ];
  }
}

module.exports = { TableurDbWebhookApi };
