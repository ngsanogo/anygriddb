#!/usr/bin/env node
/**
 * Catalog health (ADR 0041, ADR 0216). English is the source. Every other
 * language ships only when complete. French typography is checked for French
 * alone.
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { shapeFault } from "./message-shape.mjs";
import { parsePoFile } from "./parse-po.mjs";
import { frenchTypographySlip } from "../../packages/core/src/french-typography.ts";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const localesDir = path.join(root, "apps/web/locales");
const enPo = path.join(localesDir, "en/messages.po");
/**
 * Languages kept complete beside the English source: every catalog there
 * is. `lingui extract` makes one for each of `LOCALES`, just before this.
 */
const TRANSLATED = readdirSync(localesDir).filter(
  (locale) => locale !== "en" && !locale.startsWith("."),
);

/** French typography (`packages/core/src/french-typography.ts`), French only. */
const frenchTypography = (msgstr) => frenchTypographySlip(msgstr) !== null;

const enEntries = parsePoFile(enPo);
const enIds = new Set(enEntries.filter((e) => e.msgid).map((e) => e.msgid));

let emptyEn = 0;
for (const en of enEntries) {
  if (!en.msgid) continue;
  if ((en.msgstr ?? "") === "") emptyEn++;
}

console.log("PO translation report (English source)");
console.log(`  empty EN msgstr:           ${emptyEn}`);

let failed = emptyEn > 0;

for (const locale of TRANSLATED) {
  const entries = parsePoFile(path.join(localesDir, locale, "messages.po"));
  const ids = new Set(entries.filter((e) => e.msgid).map((e) => e.msgid));
  let total = 0;
  let empty = 0;
  let identical = 0;
  let shape = 0;
  let typography = 0;
  const shapeSamples = [];
  const typographySamples = [];
  for (const entry of entries) {
    if (!entry.msgid) continue;
    total++;
    const msgstr = entry.msgstr ?? "";
    if (msgstr === "") empty++;
    if (msgstr === entry.msgid) identical++;
    if (locale === "fr" && frenchTypography(msgstr)) {
      typography++;
      if (typographySamples.length < 10) typographySamples.push(msgstr);
    }
    // An empty one is counted above: it has no shape to hold to its source.
    const fault = msgstr === "" ? null : shapeFault(entry.msgid, msgstr);
    if (fault) {
      shape++;
      if (shapeSamples.length < 10) {
        shapeSamples.push({ msgid: entry.msgid.slice(0, 80), fault });
      }
    }
  }
  const onlyEn = [...enIds].filter((id) => !ids.has(id)).length;
  const onlyLocale = [...ids].filter((id) => !enIds.has(id)).length;
  const label = locale.toUpperCase();
  console.log(`  total ${label} msgids:           ${total}`);
  console.log(`  empty ${label} msgstr:           ${empty}`);
  console.log(
    `  ${label} msgstr === msgid:       ${identical} (ok for shared terms)`,
  );
  console.log(`  ${label} values, plurals, tags:  ${shape}`);
  if (locale === "fr")
    console.log(`  French typography:         ${typography}`);
  console.log(`  only in en, not ${locale}:       ${onlyEn}`);
  console.log(`  only in ${locale}:               ${onlyLocale}`);
  if (shapeSamples.length) {
    console.log(
      `  ${label}: a translation keeps its source's values, plurals and tags`,
    );
    for (const sample of shapeSamples) {
      console.log(`    ${JSON.stringify(sample.msgid)}: ${sample.fault}`);
    }
  }
  if (typographySamples.length) {
    console.log(
      "  French: use ’ for the apostrophe and a non-breaking space inside « » and before : ; ? !",
    );
    for (const sample of typographySamples) {
      console.log(`    ${JSON.stringify(sample.slice(0, 80))}`);
    }
  }
  if (
    empty > 0 ||
    onlyEn > 0 ||
    onlyLocale > 0 ||
    shape > 0 ||
    typography > 0
  ) {
    failed = true;
  }
}

if (failed) {
  console.error("\nFAIL: catalogs incomplete or mismatched");
  process.exit(1);
}
