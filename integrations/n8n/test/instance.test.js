"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { instanceOrigin } = require("../lib/instance.js");

test("an HTTPS origin is taken, its trailing slash dropped", () => {
  assert.equal(
    instanceOrigin("https://grid.example.org"),
    "https://grid.example.org",
  );
  assert.equal(
    instanceOrigin(" https://grid.example.org/ "),
    "https://grid.example.org",
  );
  assert.equal(
    instanceOrigin("https://grid.example.org///"),
    "https://grid.example.org",
  );
  assert.equal(
    instanceOrigin("https://grid.example.org:8443"),
    "https://grid.example.org:8443",
  );
});

test("HTTP is taken on the machine's own loopback only", () => {
  assert.equal(
    instanceOrigin("http://localhost:3000"),
    "http://localhost:3000",
  );
  assert.equal(
    instanceOrigin("http://127.0.0.1:3000"),
    "http://127.0.0.1:3000",
  );
  assert.throws(() => instanceOrigin("http://grid.example.org"), /https/);
});

test("a path, a query, an account or no address is refused", () => {
  assert.throws(
    () => instanceOrigin("https://grid.example.org/api"),
    /origin alone/,
  );
  assert.throws(
    () => instanceOrigin("https://grid.example.org/api/"),
    /origin alone/,
  );
  assert.throws(
    () => instanceOrigin("https://grid.example.org/?a=1"),
    /origin alone/,
  );
  assert.throws(
    () => instanceOrigin("https://me:pw@grid.example.org"),
    /no account/,
  );
  assert.throws(() => instanceOrigin("grid.example.org"), /address/);
  assert.throws(() => instanceOrigin(""), /address/);
  assert.throws(() => instanceOrigin(undefined), /address/);
  assert.throws(() => instanceOrigin("ftp://grid.example.org"), /https/);
});
