// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Issa Sanogo
"use strict";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function pathWithoutTrailingSlashes(pathname) {
  let end = pathname.length;
  while (end > 0 && pathname.charAt(end - 1) === "/") {
    end -= 1;
  }
  return pathname.slice(0, end);
}

/**
 * The instance's origin, from the address typed in the credential: HTTPS,
 * or HTTP on the machine's own loopback, with no account, path or query.
 */
function instanceOrigin(typed) {
  const text = String(typed ?? "").trim();
  let url;
  try {
    url = new URL(text);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new Error(
      "The instance URL is the address people open, such as https://grid.example.org.",
      { cause: error },
    );
  }
  const loopback = url.protocol === "http:" && LOOPBACK.has(url.hostname);
  if (url.protocol !== "https:" && !loopback) {
    throw new Error("The instance URL starts with https://.");
  }
  if (url.username !== "" || url.password !== "") {
    throw new Error("The instance URL names no account.");
  }
  if (
    pathWithoutTrailingSlashes(url.pathname) !== "" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "The instance URL is its origin alone, such as https://grid.example.org.",
    );
  }
  return url.origin;
}

module.exports = { instanceOrigin };
