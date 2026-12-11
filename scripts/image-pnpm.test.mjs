import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { imagePnpmProblems } from "./image-pnpm.mjs";

const SUM = "0".repeat(64);
const recipe = (version, checksum = `--checksum=sha256:${SUM} `) =>
  [
    "FROM node:26 AS base",
    `ADD ${checksum}\\`,
    `    https://registry.npmjs.org/pnpm/-/pnpm-${version}.tgz /tmp/pnpm.tgz`,
    "RUN tar -xzf /tmp/pnpm.tgz",
  ].join("\n");

test("takes the archive of the version the repository declares", () => {
  assert.deepEqual(
    imagePnpmProblems(recipe("11.2.3"), { packageManager: "pnpm@11.2.3" }),
    [],
  );
});

test("the repository's own recipe and manifest agree", () => {
  const dockerfile = readFileSync(
    new URL("../docker/Dockerfile", import.meta.url),
    "utf8",
  );
  const manifest = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(imagePnpmProblems(dockerfile, manifest), []);
});

test("refuses the archive of another version", () => {
  assert.deepEqual(
    imagePnpmProblems(recipe("11.2.3"), { packageManager: "pnpm@11.2.4" }),
    [
      "docker/Dockerfile: the image builds with pnpm 11.2.3, package.json declares 11.2.4",
    ],
  );
});

test("refuses an archive without its checksum, none, or two", () => {
  const manifest = { packageManager: "pnpm@11.2.3" };
  const said = /pnpm's archive is added once, with its checksum/;
  for (const dockerfile of [
    recipe("11.2.3", ""),
    "FROM node:26\nRUN npm install --global pnpm@11.2.3",
    `${recipe("11.2.3")}\n${recipe("11.2.3")}`,
  ]) {
    const problems = imagePnpmProblems(dockerfile, manifest);
    assert.equal(problems.length, 1);
    assert.match(problems[0], said);
  }
});

test("refuses a manifest that declares no exact pnpm", () => {
  for (const packageManager of [undefined, "pnpm@11", "yarn@4.0.0"]) {
    assert.deepEqual(imagePnpmProblems(recipe("11.2.3"), { packageManager }), [
      'package.json: "packageManager" is not pnpm@MAJOR.MINOR.PATCH',
    ]);
  }
});
