// A webhook catcher for compose.try.yml: HTTPS on 8443, the last requests
// kept in memory and shown on GET /. Bound to a documentation address so
// TableurDB accepts it as a public target (ADR 0125).
"use strict";
const https = require("node:https");
const fs = require("node:fs");

const cert = fs.readFileSync("/certs/hooks.example/hooks.example_cert.pem");
const key = fs.readFileSync("/certs/hooks.example/hooks.example_key.pem");
const kept = [];
const LIMIT = 20;
const BODY = 64 * 1024;

https
  .createServer({ cert, key }, (req, res) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      if (size < BODY) chunks.push(chunk);
      size += chunk.length;
    });
    req.on("end", () => {
      if (
        req.method === "GET" &&
        (req.url === "/health" || req.url === "/healthz")
      ) {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("ok");
        return;
      }
      if (
        req.method === "GET" &&
        (req.url === "/" || req.url === "/requests")
      ) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(kept));
        return;
      }
      kept.unshift({
        at: new Date().toISOString(),
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: Buffer.concat(chunks).toString("utf8").slice(0, BODY),
      });
      if (kept.length > LIMIT) kept.length = LIMIT;
      res.writeHead(204);
      res.end();
    });
  })
  .listen(8443, "0.0.0.0");
