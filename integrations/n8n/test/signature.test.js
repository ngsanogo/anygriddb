"use strict";

const assert = require("node:assert/strict");
const { createHmac, randomBytes } = require("node:crypto");
const { test } = require("node:test");
const { deliveryRefusal } = require("../lib/signature.js");

const KEY = randomBytes(32);
const SECRET = `whsec_${KEY.toString("base64")}`;
const BODY = Buffer.from('{"id":"d1","event":"insert","row":null}');
const NOW = 1_797_000_000_000;

/** A delivery signed as TableurDB signs one. */
function signed(overrides = {}) {
  const id = overrides.id ?? "d1";
  const timestamp = overrides.timestamp ?? String(NOW / 1000);
  const key = overrides.key ?? KEY;
  const body = overrides.signedBody ?? BODY;
  const mac = createHmac("sha256", key)
    .update(`${id}.${timestamp}.`)
    .update(body)
    .digest("base64");
  return {
    secret: SECRET,
    id,
    timestamp,
    signature: `v1,${mac}`,
    body: BODY,
    now: NOW,
    ...overrides,
  };
}

test("a delivery signed with the webhook's secret is taken", () => {
  assert.equal(deliveryRefusal(signed()), null);
});

test("a body given as text is read as its bytes", () => {
  assert.equal(deliveryRefusal(signed({ body: BODY.toString() })), null);
});

test("one valid signature among several is enough", () => {
  const delivery = signed();
  delivery.signature = `v1,${Buffer.alloc(32).toString("base64")} ${delivery.signature}`;
  assert.equal(deliveryRefusal(delivery), null);
});

test("a secret typed by hand is its own characters", () => {
  const typed = "a secret typed by hand";
  const delivery = signed({ key: Buffer.from(typed, "utf8") });
  assert.equal(deliveryRefusal({ ...delivery, secret: typed }), null);
});

test("a delivery with no signature is refused", () => {
  assert.equal(
    deliveryRefusal({ ...signed(), signature: undefined }),
    "unsigned",
  );
  assert.equal(deliveryRefusal({ ...signed(), id: "" }), "unsigned");
  assert.equal(deliveryRefusal({ ...signed(), timestamp: "soon" }), "unsigned");
});

test("a delivery signed with another secret is refused", () => {
  assert.equal(deliveryRefusal(signed({ key: randomBytes(32) })), "mismatch");
});

test("a body changed after it was signed is refused", () => {
  const delivery = signed({
    body: Buffer.from('{"id":"d1","event":"delete"}'),
  });
  assert.equal(deliveryRefusal(delivery), "mismatch");
});

test("a signature moved to another delivery id is refused", () => {
  const delivery = signed();
  assert.equal(deliveryRefusal({ ...delivery, id: "d2" }), "mismatch");
});

test("a signature of another version is not read", () => {
  const delivery = signed();
  delivery.signature = delivery.signature.replace("v1,", "v2,");
  assert.equal(deliveryRefusal(delivery), "mismatch");
});

test("a delivery older or newer than five minutes is refused", () => {
  const old = String(NOW / 1000 - 301);
  const ahead = String(NOW / 1000 + 301);
  assert.equal(deliveryRefusal(signed({ timestamp: old })), "stale");
  assert.equal(deliveryRefusal(signed({ timestamp: ahead })), "stale");
  assert.equal(
    deliveryRefusal(signed({ timestamp: String(NOW / 1000 - 299) })),
    null,
  );
});

test("no secret refuses everything", () => {
  assert.equal(deliveryRefusal({ ...signed(), secret: "" }), "no_secret");
  assert.equal(
    deliveryRefusal({ ...signed(), secret: undefined }),
    "no_secret",
  );
});
