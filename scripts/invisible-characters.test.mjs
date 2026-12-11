import assert from "node:assert/strict";
import { test } from "node:test";
import { invisibleCharacters } from "./invisible-characters.mjs";

test("finds a byte order mark, a direction mark and a space of no width", () => {
  const text = [
    `const BOM = "${"\ufeff"}";`,
    "plain",
    `const id = "a${"\u200b"}b";`,
    `// ${"\u202e"}reversed${"\u202c"}`,
    `\`${"\u2066"}14/03/2026${"\u2069"}\``,
    `soft${"\u00ad"}hyphen`,
  ].join("\n");
  assert.deepEqual(invisibleCharacters(text), [1, 3, 4, 5, 6]);
});

test("leaves alone escapes, French spaces and letters of any script", () => {
  const text = [
    String.raw`const BOM = "\ufeff";`,
    String.raw`.replace(/[\u2066-\u2069]/g, "")`,
    `Nom${"\u202f"}: valeur${"\u00a0"}!`,
    "Réunion, 東京, القاهرة",
  ].join("\n");
  assert.deepEqual(invisibleCharacters(text), []);
});
