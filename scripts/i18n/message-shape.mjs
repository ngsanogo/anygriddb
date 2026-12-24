/**
 * What a message asks of whoever translates it: the values it shows, the
 * choices it makes on them (a plural, a select) and the tags it wraps text
 * in. A translation that names another value, drops a plural, leaves a
 * choice without its last resort, or loses a tag would show braces, a bare
 * `#`, or nothing where a link was.
 */

const CHOICES = new Set(["plural", "select", "selectordinal"]);

const byName = (a, b) => a.localeCompare(b, "en");

class Unreadable extends Error {}

/** Reads one message from `at`, up to the brace that closes it when nested. */
function read(text, at, nested, shape) {
  let i = at;
  while (i < text.length) {
    const char = text[i];
    // ICU's quote: an apostrophe before a brace says the brace is text.
    if (char === "'" && (text[i + 1] === "{" || text[i + 1] === "}")) {
      const end = text.indexOf("'", i + 2);
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    if (char === "}") {
      if (!nested) throw new Unreadable("a brace closes nothing");
      return i + 1;
    }
    if (char === "{") {
      i = readValue(text, i + 1, shape);
      continue;
    }
    i += 1;
  }
  if (nested) throw new Unreadable("a brace is left open");
  return i;
}

/** Where the text goes on after the spaces at `at`. */
function afterSpace(text, at) {
  let i = at;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  return i;
}

/** Reads `name}`, `name, kind}` or `name, plural, one {…} other {…}}`. */
function readValue(text, at, shape) {
  const named = /^\s*([\w.]+)\s*([,}])/.exec(text.slice(at));
  if (!named) throw new Unreadable("a brace opens no value");
  const name = named[1];
  let i = at + named[0].length;
  if (named[2] === "}") {
    shape.values.add(`${name}:value`);
    return i;
  }
  const typed = /^\s*(\w+)\s*([,}])/.exec(text.slice(i));
  if (!typed) throw new Unreadable(`{${name}} has no kind`);
  const kind = typed[1];
  i += typed[0].length;
  shape.values.add(`${name}:${kind}`);
  if (!CHOICES.has(kind)) {
    // A number's or a date's style: up to the brace that closes the value.
    if (typed[2] === "}") return i;
    const end = text.indexOf("}", i);
    if (end === -1) throw new Unreadable(`{${name}} is left open`);
    return end + 1;
  }
  if (typed[2] === "}") throw new Unreadable(`{${name}} offers no choice`);
  const keys = [];
  for (;;) {
    i = afterSpace(text, i);
    if (text[i] === "}") {
      i += 1;
      break;
    }
    let end = i;
    while (end < text.length && !/[\s{}]/.test(text[end])) end += 1;
    const key = text.slice(i, end);
    // A plural's `offset:1` stands before its first key, and is none.
    if (/^offset:\d+$/.test(key)) {
      i = end;
      continue;
    }
    i = afterSpace(text, end);
    if (key === "" || text[i] !== "{") {
      throw new Unreadable(`a choice of {${name}} cannot be read`);
    }
    keys.push(key);
    i = read(text, i + 1, true, shape);
  }
  shape.choices.push({ name, kind, keys });
  return i;
}

/**
 * The shape of a message: its values with their kinds, its choices with
 * their keys, and its tags. Null when it does not read as a message.
 */
export function messageShape(text) {
  const shape = { values: new Set(), choices: [], tags: new Set() };
  try {
    read(text, 0, false, shape);
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
  for (const [, tag] of text.matchAll(/<\/?(\w+)\s*\/?>/g)) shape.tags.add(tag);
  return {
    values: [...shape.values].sort(byName),
    choices: shape.choices,
    tags: [...shape.tags].sort(byName),
  };
}

/**
 * What a translation lost or changed of its source's shape, in a few
 * words, or null when it kept it. The categories of a plural (`one`,
 * `few`, `many`) are the language's own and are not compared; a count
 * written out (`=0`) and the keys of a select are the source's.
 */
export function shapeFault(source, translation) {
  const asked = messageShape(source);
  // A source that does not read is not the translation's fault.
  if (!asked) return null;
  const given = messageShape(translation);
  if (!given) return "does not read as a message";
  if (asked.values.join() !== given.values.join()) {
    return `values ${given.values.join(", ") || "none"}, not ${asked.values.join(", ") || "none"}`;
  }
  if (asked.tags.join() !== given.tags.join()) {
    return `tags ${given.tags.join(", ") || "none"}, not ${asked.tags.join(", ") || "none"}`;
  }
  for (const choice of given.choices) {
    if (!choice.keys.includes("other")) {
      return `{${choice.name}} has no "other"`;
    }
  }
  for (const choice of asked.choices) {
    const twin = given.choices.find(
      (candidate) =>
        candidate.name === choice.name && candidate.kind === choice.kind,
    );
    if (!twin) return `{${choice.name}} is no longer a ${choice.kind}`;
    const kept =
      choice.kind === "select"
        ? choice.keys
        : choice.keys.filter((key) => key.startsWith("="));
    const missing = kept.filter((key) => !twin.keys.includes(key));
    if (missing.length > 0) {
      return `{${choice.name}} lost ${missing.join(", ")}`;
    }
    if (choice.kind === "select") {
      const added = twin.keys.filter((key) => !choice.keys.includes(key));
      if (added.length > 0) {
        return `{${choice.name}} gained ${added.join(", ")}`;
      }
    }
  }
  return null;
}
