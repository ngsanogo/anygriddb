"use strict";

const assert = require("node:assert/strict");
const { existsSync } = require("node:fs");
const { basename, join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { instanceOrigin } = require("../lib/instance.js");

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

test("the package names the repository and the folder it comes from", () => {
  const { url, directory } = manifest.repository;
  assert.equal(url, "git+https://github.com/tableurdb/tableurdb.git");
  assert.ok(
    ROOT.endsWith(join(...directory.split("/"))),
    `${directory} is this package's folder`,
  );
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
  const credential = loaded("credentials/TableurDbOAuth2Api.credentials.js");
  const field = (name) => credential.properties.find((p) => p.name === name);
  assert.deepEqual(credential.extends, ["oAuth2Api"]);
  assert.equal(field("grantType").default, "pkce");
  assert.equal(field("grantType").type, "hidden");
  assert.equal(field("authentication").default, "header");
  assert.match(field("authUrl").default, /instanceUrl.*\/oauth\/authorize$/);
  assert.match(field("accessTokenUrl").default, /instanceUrl.*\/oauth\/token$/);
});

/** A credential's field as n8n resolves it: each `{{ }}` evaluated. */
function resolved(template, instanceUrl) {
  assert.ok(template.startsWith("="));
  return template
    .slice(1)
    .replace(/\{\{([\s\S]*?)\}\}/g, (_whole, code) =>
      String(runInNewContext(code, { $self: { instanceUrl } })),
    );
}

test("the OAuth2 credential signs in only where the nodes would call", () => {
  const credential = loaded("credentials/TableurDbOAuth2Api.credentials.js");
  const field = (name) => credential.properties.find((p) => p.name === name);
  const typed = [
    "https://grid.example.org",
    "  https://grid.example.org//  ",
    "https://grid.example.org:8443",
    "http://localhost:5678",
    "http://127.0.0.1",
    "http://[::1]:3000/",
    "http://grid.example.org",
    "http://localhost.example.org",
    "https://ops:secret@grid.example.org",
    "https://grid.example.org/api",
    "https://grid.example.org\\api",
    "https://grid.example.org?tenant=1",
    "https://grid.example.org#top",
    "ftp://grid.example.org",
    "grid.example.org",
    "https://",
  ];
  let taken = 0;
  for (const address of typed) {
    let origin = null;
    try {
      origin = instanceOrigin(address);
    } catch (error) {
      assert.ok(error instanceof Error);
    }
    for (const [name, path] of [
      ["authUrl", "/oauth/authorize"],
      ["accessTokenUrl", "/oauth/token"],
    ]) {
      const url = new URL(resolved(field(name).default, address));
      if (origin) {
        assert.equal(url.href, `${origin}${path}`, address);
      } else {
        // An address the nodes refuse sends the sign-in nowhere.
        assert.equal(url.protocol, "https:", address);
        assert.match(url.hostname, /\.invalid$/, address);
      }
    }
    if (origin) taken += 1;
  }
  assert.equal(taken, 6);
});

test("the trigger has no input and listens on one POST", () => {
  const trigger = loaded("nodes/TableurDbTrigger/TableurDbTrigger.node.js");
  assert.deepEqual(trigger.description.inputs, []);
  assert.equal(trigger.description.webhooks.length, 1);
  assert.equal(trigger.description.webhooks[0].httpMethod, "POST");
  assert.match(trigger.description.name, /Trigger$/);
});
