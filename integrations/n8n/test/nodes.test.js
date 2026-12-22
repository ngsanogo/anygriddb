"use strict";

const assert = require("node:assert/strict");
const { createHmac, randomBytes } = require("node:crypto");
const { test } = require("node:test");
const { AnyGridDb } = require("../nodes/AnyGridDb/AnyGridDb.node.js");
const {
  AnyGridDbTrigger,
} = require("../nodes/AnyGridDbTrigger/AnyGridDbTrigger.node.js");

const ORIGIN = "https://grid.example.org";
const TABLE = "01a287d8-c129-7455-9dde-b9e4274281bf";

/**
 * What n8n hands a node when it runs it: parameters per item, the
 * credential, and a request helper, here answering from `answers` in order.
 */
function running(parameters, answers, items = [{ json: {} }]) {
  const calls = [];
  const context = {
    getInputData: () => items,
    getNodeParameter: (name, _index, fallback) =>
      name in parameters ? parameters[name] : fallback,
    getCredentials: async () => ({ instanceUrl: `${ORIGIN}/` }),
    continueOnFail: () => parameters.continueOnFail === true,
    helpers: {
      async httpRequestWithAuthentication(credential, options) {
        calls.push({ credential, ...options });
        const next = answers.shift();
        if (next instanceof Error) throw next;
        return next;
      },
    },
  };
  return { context, calls };
}

const run = (parameters, answers, items) => {
  const { context, calls } = running(parameters, answers, items);
  return new AnyGridDb().execute
    .call(context)
    .then(([out]) => ({ out, calls }));
};

test("get many reads one page of the asked size", async () => {
  const { out, calls } = await run(
    {
      operation: "getAll",
      table: TABLE,
      returnAll: false,
      limit: 2,
      listOptions: { sort: "-title", search: " " },
    },
    [{ records: [{ id: "a" }, { id: "b" }], next: "cursor" }],
  );
  assert.deepEqual(
    out.map((item) => item.json.id),
    ["a", "b"],
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].credential, "anyGridDbOAuth2Api");
  assert.equal(calls[0].url, `${ORIGIN}/api/v1/tables/${TABLE}/records`);
  assert.deepEqual(calls[0].qs, { sort: "-title", limit: 2 });
});

test("return all follows next until the last page", async () => {
  const { out, calls } = await run(
    { operation: "getAll", table: TABLE, returnAll: true, listOptions: {} },
    [
      { records: [{ id: "a" }], next: "n1" },
      { records: [{ id: "b" }], next: null },
    ],
  );
  assert.deepEqual(
    out.map((item) => item.json.id),
    ["a", "b"],
  );
  assert.deepEqual(
    calls.map((call) => call.qs),
    [{ limit: 1000 }, { limit: 1000, after: "n1" }],
  );
});

test("create sends one record and answers it as stored", async () => {
  const { out, calls } = await run(
    {
      operation: "create",
      table: TABLE,
      fields: '{"title":"Kettle"}',
      writeOptions: { typecast: true },
    },
    [{ records: [{ id: "r1" }] }, { id: "r1", fields: { title: "Kettle" } }],
  );
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, {
    records: [{ fields: { title: "Kettle" } }],
    typecast: true,
  });
  assert.equal(calls[1].method, "GET");
  assert.equal(calls[1].url, `${ORIGIN}/api/v1/tables/${TABLE}/records/r1`);
  assert.deepEqual(out[0].json, { id: "r1", fields: { title: "Kettle" } });
});

test("update changes the fields given, of the record named", async () => {
  const { calls } = await run(
    {
      operation: "update",
      table: TABLE,
      recordId: " r1 ",
      fields: { amount: 3 },
    },
    [{ records: [{ id: "r1" }] }, { id: "r1" }],
  );
  assert.equal(calls[0].method, "PATCH");
  assert.deepEqual(calls[0].body, {
    records: [{ id: "r1", fields: { amount: 3 } }],
  });
});

test("create or update sends the key field, and answers the record as stored", async () => {
  const { out, calls } = await run(
    {
      operation: "upsert",
      table: TABLE,
      keyField: " code ",
      fields: { code: "A1", amount: 3 },
      writeOptions: { typecast: true },
    },
    [
      { records: [{ id: "r1", created: false }] },
      { id: "r1", fields: { code: "A1", amount: 3 } },
    ],
  );
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].url, `${ORIGIN}/api/v1/tables/${TABLE}/records/by-key`);
  assert.deepEqual(calls[0].body, {
    key: "code",
    records: [{ fields: { code: "A1", amount: 3 } }],
    typecast: true,
  });
  assert.equal(calls[1].url, `${ORIGIN}/api/v1/tables/${TABLE}/records/r1`);
  assert.deepEqual(out[0].json, {
    id: "r1",
    fields: { code: "A1", amount: 3 },
  });
  await assert.rejects(
    run({ operation: "upsert", table: TABLE, keyField: " ", fields: {} }, []),
    /Give the key field/,
  );
});

test("delete names the record in the query", async () => {
  const { out, calls } = await run(
    { operation: "delete", table: TABLE, recordId: "r1" },
    [{ records: [{ id: "r1", deleted: true }] }],
  );
  assert.equal(calls[0].method, "DELETE");
  assert.deepEqual(calls[0].qs, { records: "r1" });
  assert.deepEqual(out[0].json, { id: "r1", deleted: true });
});

test("fields that are not an object, or no table, are refused before any call", async () => {
  for (const fields of ["[1]", "title", "null", 3]) {
    const { calls } = running({}, []);
    await assert.rejects(
      run({ operation: "create", table: TABLE, fields }, []),
      /Fields is a JSON object/,
    );
    assert.equal(calls.length, 0);
  }
  await assert.rejects(
    run({ operation: "getAll", table: " " }, []),
    /Give the table/,
  );
});

test("an instance URL with a path is refused before any call", async () => {
  const { context, calls } = running(
    { operation: "get", table: TABLE, recordId: "r1" },
    [],
  );
  context.getCredentials = async () => ({ instanceUrl: `${ORIGIN}/api` });
  await assert.rejects(new AnyGridDb().execute.call(context), /origin alone/);
  assert.equal(calls.length, 0);
});

test("continue on fail keeps the refusal's code beside the item", async () => {
  const refusal = Object.assign(
    new Error("Request failed with status code 403"),
    {
      cause: { response: { data: { error: { code: "access_denied" } } } },
    },
  );
  const { out } = await run(
    { operation: "get", table: TABLE, recordId: "r1", continueOnFail: true },
    [refusal],
  );
  assert.deepEqual(out[0].json, { error: "access_denied" });
});

const KEY = randomBytes(32);

/** What n8n hands the trigger for one delivery, and what it answers. */
function delivery({
  events = ["insert"],
  event = "insert",
  key = KEY,
  at = Date.now(),
} = {}) {
  const body = JSON.stringify({
    id: "d1",
    event,
    table: { id: TABLE },
    row: null,
  });
  const timestamp = String(Math.floor(at / 1000));
  const mac = createHmac("sha256", key)
    .update(`d1.${timestamp}.${body}`)
    .digest("base64");
  const answered = {};
  const context = {
    getRequestObject: () => ({
      rawBody: Buffer.from(body),
      headers: {
        "webhook-id": "d1",
        "webhook-timestamp": timestamp,
        "webhook-signature": `v1,${mac}`,
      },
    }),
    getResponseObject: () => ({
      status(code) {
        answered.status = code;
        return this;
      },
      json(value) {
        answered.json = value;
        return this;
      },
    }),
    getCredentials: async () => ({ secret: `whsec_${KEY.toString("base64")}` }),
    getBodyData: () => JSON.parse(body),
    getNodeParameter: () => events,
    helpers: { returnJsonArray: (value) => [{ json: value }] },
  };
  return new AnyGridDbTrigger().webhook
    .call(context)
    .then((result) => ({ result, answered }));
}

test("a signed delivery of a chosen event starts the workflow", async () => {
  const { result, answered } = await delivery();
  assert.equal(result.workflowData[0][0].json.event, "insert");
  assert.equal(answered.status, undefined);
});

test("a signed delivery of another event is answered and starts nothing", async () => {
  const { result } = await delivery({ event: "update" });
  assert.equal(result.workflowData, undefined);
  assert.deepEqual(result.webhookResponse, { received: true });
});

test("a delivery signed with another secret is answered 401 and starts nothing", async () => {
  const { result, answered } = await delivery({ key: randomBytes(32) });
  assert.equal(answered.status, 401);
  assert.equal(result.noWebhookResponse, true);
  assert.equal(result.workflowData, undefined);
});

test("an old delivery is answered 401", async () => {
  const { answered } = await delivery({ at: Date.now() - 10 * 60_000 });
  assert.equal(answered.status, 401);
});
