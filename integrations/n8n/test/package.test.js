"use strict";

const assert = require("node:assert/strict");
const { existsSync } = require("node:fs");
const { basename, join } = require("node:path");
const { test } = require("node:test");

const ROOT = join(__dirname, "..");
const manifest = require("../package.json");

/** What n8n does with a path of the manifest: the class named after its file. */
function loaded(path) {
  const [className] = basename(path).split(".");
  const exported = require(join(ROOT, path))[className];
  assert.equal(typeof exported, "function", `${path} exports ${className}`);
  const instance = new exported();
  assert.equal(instance.constructor.name, className);
  return instance;
}

test("every node and credential n8n is told of loads by its file's name", () => {
  for (const path of [...manifest.n8n.nodes, ...manifest.n8n.credentials]) {
    assert.ok(existsSync(join(ROOT, path)), `${path} is there`);
    loaded(path);
  }
});

test("the package says it is a community node package of API version 1", () => {
  assert.ok(manifest.keywords.includes("n8n-community-node-package"));
  assert.equal(manifest.n8n.n8nNodesApiVersion, 1);
  assert.match(manifest.name, /^n8n-nodes-/);
  assert.equal(manifest.dependencies, undefined);
});

test("a node asks only for credentials the package brings", () => {
  const names = manifest.n8n.credentials.map((path) => loaded(path).name);
  for (const path of manifest.n8n.nodes) {
    for (const { name } of loaded(path).description.credentials ?? []) {
      assert.ok(names.includes(name), `${path} asks ${name}`);
    }
  }
});

test("each node's icon ships with it", () => {
  for (const path of manifest.n8n.nodes) {
    const icon = loaded(path).description.icon;
    assert.match(icon, /^file:/);
    assert.ok(existsSync(join(ROOT, path, "..", icon.slice("file:".length))));
  }
});

test("the OAuth2 credential asks for PKCE and sends its secret in a header", () => {
  const credential = loaded("credentials/AnyGridDbOAuth2Api.credentials.js");
  const field = (name) => credential.properties.find((p) => p.name === name);
  assert.deepEqual(credential.extends, ["oAuth2Api"]);
  assert.equal(field("grantType").default, "pkce");
  assert.equal(field("grantType").type, "hidden");
  assert.equal(field("authentication").default, "header");
  assert.match(field("authUrl").default, /instanceUrl.*\/oauth\/authorize$/);
  assert.match(field("accessTokenUrl").default, /instanceUrl.*\/oauth\/token$/);
});

test("the trigger has no input and listens on one POST", () => {
  const trigger = loaded("nodes/AnyGridDbTrigger/AnyGridDbTrigger.node.js");
  assert.deepEqual(trigger.description.inputs, []);
  assert.equal(trigger.description.webhooks.length, 1);
  assert.equal(trigger.description.webhooks[0].httpMethod, "POST");
  assert.match(trigger.description.name, /Trigger$/);
});
