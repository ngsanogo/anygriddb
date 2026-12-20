#!/usr/bin/env node
/**
 * Catalog health (ADR 0041, ADR 0216). English is the source. Every other
 * language ships only when complete. French typography is checked for French
 * alone.
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parsePoFile } from "./parse-po.mjs";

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

function extractPlaceholders(text) {
  const names = [];
  const re = /\{([a-zA-Z_][\w]*)\}/g;
  let m;
  while ((m = re.exec(text))) {
    if (!names.includes(m[1])) names.push(m[1]);
  }
  return names.sort((a, b) => a.localeCompare(b, "en"));
}

/**
 * French typography: a typographic apostrophe, a non-breaking space inside
 * « », and one before a colon, a semicolon, a question mark or an
 * exclamation mark that ends a clause. A mark that opens a piece of code
 * (`?records=`, `!=`) is not one. Not applied to other languages.
 */
const STRAIGHT_APOSTROPHE = /'/;
const BREAKING_SPACE = / [:;?!](?=\s|$|[»).}])/;
const BREAKING_QUOTE = /« | »/;

function frenchTypography(msgstr) {
  return (
    STRAIGHT_APOSTROPHE.test(msgstr) ||
    BREAKING_SPACE.test(msgstr) ||
    BREAKING_QUOTE.test(msgstr)
  );
}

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
  let placeholderMismatch = 0;
  let typography = 0;
  const mismatchSamples = [];
  const typographySamples = [];
  for (const entry of entries) {
    if (!entry.msgid) continue;
    total++;
    const msgstr = entry.msgstr ?? "";
    if (msgstr === "") empty++;
    if (msgstr === entry.msgid) identical++;
    const idPh = extractPlaceholders(entry.msgid);
    const strPh = extractPlaceholders(msgstr);
    if (locale === "fr" && frenchTypography(msgstr)) {
      typography++;
      if (typographySamples.length < 10) typographySamples.push(msgstr);
    }
    if (idPh.join(",") !== strPh.join(",")) {
      placeholderMismatch++;
      if (mismatchSamples.length < 10) {
        mismatchSamples.push({
          msgid: entry.msgid.slice(0, 80),
          idPh,
          strPh,
        });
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
  console.log(`  ${label} placeholder mismatches: ${placeholderMismatch}`);
  if (locale === "fr")
    console.log(`  French typography:         ${typography}`);
  console.log(`  only in en, not ${locale}:       ${onlyEn}`);
  console.log(`  only in ${locale}:               ${onlyLocale}`);
  if (mismatchSamples.length) {
    console.log(`  sample ${label} mismatches:`);
    for (const s of mismatchSamples) {
      console.log(`    ${JSON.stringify(s.msgid)} id=${s.idPh} str=${s.strPh}`);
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
    placeholderMismatch > 0 ||
    typography > 0
  ) {
    failed = true;
  }
}

if (failed) {
  console.error("\nFAIL: catalogs incomplete or mismatched");
  process.exit(1);
}
