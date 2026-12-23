// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Issa Sanogo
"use strict";

const { createHmac, timingSafeEqual } = require("node:crypto");

/** How far a delivery's time may be from this machine's clock, in seconds. */
const TOLERANCE_SECONDS = 5 * 60;

/** A secret as TableurDB shows one: its bytes in base64, marked. */
const MARKED = /^whsec_([A-Za-z0-9+/]+={0,2})$/;

/**
 * The key a secret stands for. A marked one is its bytes; one typed by an
 * administrator is its own characters.
 */
function signingKey(secret) {
  const marked = MARKED.exec(secret);
  return marked
    ? Buffer.from(marked[1], "base64")
    : Buffer.from(secret, "utf8");
}

/**
 * Why a delivery is refused, or null when it was signed with this secret.
 * TableurDB signs as Standard Webhooks does: an HMAC-SHA256 of
 * `<webhook-id>.<webhook-timestamp>.<body>`, in base64 after `v1,`, the
 * time being the attempt's. The body is the bytes received, unparsed.
 */
function deliveryRefusal(delivery) {
  const { secret, id, timestamp, signature, body } = delivery;
  const now = delivery.now ?? Date.now();
  if (typeof secret !== "string" || secret.trim() === "") return "no_secret";
  if (!id || !timestamp || !signature) return "unsigned";
  if (!/^\d{1,12}$/.test(timestamp)) return "unsigned";
  if (Math.abs(now / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) {
    return "stale";
  }
  const expected = createHmac("sha256", signingKey(secret.trim()))
    .update(`${id}.${timestamp}.`)
    .update(body ?? "")
    .digest();
  for (const part of String(signature).split(" ")) {
    const comma = part.indexOf(",");
    if (comma < 0 || part.slice(0, comma) !== "v1") continue;
    const given = Buffer.from(part.slice(comma + 1), "base64");
    if (given.length === expected.length && timingSafeEqual(given, expected)) {
      return null;
    }
  }
  return "mismatch";
}

module.exports = { deliveryRefusal, TOLERANCE_SECONDS };
