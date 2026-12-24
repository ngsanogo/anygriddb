import assert from "node:assert/strict";
import { test } from "node:test";
import { messageShape, shapeFault } from "./message-shape.mjs";

const ROWS = "{0, plural, =0 {no row} one {# row} other {# rows}}";

test("a translation that keeps its source's shape has no fault", () => {
  assert.equal(
    shapeFault(
      ROWS,
      "{0, plural, =0 {aucune ligne} one {# ligne} other {# lignes}}",
    ),
    null,
  );
  // A language's own categories are its own: Polish has more than English.
  assert.equal(
    shapeFault(
      "{count, plural, one {# row} other {# rows}}",
      "{count, plural, one {# wiersz} few {# wiersze} many {# wierszy} other {# wiersza}}",
    ),
    null,
  );
  assert.equal(
    shapeFault(
      "Hello {name}, see <0>the guide</0>",
      "Bonjour {name}, voir <0>le guide</0>",
    ),
    null,
  );
  assert.equal(shapeFault("Plain text", "Texte simple"), null);
  // A brace said to be text is no value.
  assert.equal(
    shapeFault("Write '{'name'}' as it is", "Écrivez '{'name'}' tel quel"),
    null,
  );
});

test("a plural dropped, renamed or left without its last resort is a fault", () => {
  assert.match(shapeFault(ROWS, "# lignes"), /values none/);
  assert.match(
    shapeFault(ROWS, "{count, plural, one {# ligne} other {# lignes}}"),
    /values count:plural/,
  );
  assert.match(
    shapeFault(ROWS, "{0, plural, =0 {aucune} one {# ligne}}"),
    /no "other"/,
  );
  assert.match(
    shapeFault(ROWS, "{0, plural, one {# ligne} other {# lignes}}"),
    /lost =0/,
  );
  assert.match(shapeFault(ROWS, "{0} lignes"), /values 0:value/);
});

test("a value, a select's key or a tag lost or added is a fault", () => {
  assert.match(
    shapeFault("Hello {name}", "Bonjour"),
    /values none, not name:value/,
  );
  assert.match(
    shapeFault("Hello {0}", "Bonjour {1}"),
    /values 1:value, not 0:value/,
  );
  const select = "{kind, select, row {a row} field {a field} other {a thing}}";
  assert.equal(
    shapeFault(
      select,
      "{kind, select, row {une ligne} field {un champ} other {une chose}}",
    ),
    null,
  );
  assert.match(
    shapeFault(select, "{kind, select, row {une ligne} other {une chose}}"),
    /lost field/,
  );
  assert.match(
    shapeFault(select, "{kind, select, row {x} field {y} champ {z} other {w}}"),
    /gained champ/,
  );
  assert.match(
    shapeFault("See <0>the guide</0>", "Voir le guide"),
    /tags none, not 0/,
  );
});

test("what does not read as a message is said so", () => {
  assert.equal(
    shapeFault(ROWS, "{0, plural, one {# ligne} other {# lignes}"),
    "does not read as a message",
  );
  assert.equal(
    shapeFault("Hello {name}", "Bonjour {name"),
    "does not read as a message",
  );
  assert.equal(
    shapeFault("Hello {name}", "Bonjour name}"),
    "does not read as a message",
  );
  assert.equal(messageShape("{0, plural}"), null);
  // A source that does not read is not held against its translation.
  assert.equal(shapeFault("Hello {name", "Bonjour"), null);
});

test("a message's shape names its values, its choices and its tags", () => {
  assert.deepEqual(
    messageShape(
      "{a} and {b, number} of <1>{0, plural, offset:1 one {#} other {{b}}}</1>",
    ),
    {
      values: ["0:plural", "a:value", "b:number", "b:value"],
      choices: [{ name: "0", kind: "plural", keys: ["one", "other"] }],
      tags: ["1"],
    },
  );
});
