import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Collaborator } from "../../lib/types";
import { groupsPeople, useKeyLabel } from "./key-label";

i18n.load("en", {});
i18n.activate("en");

const people = new Map(
  [
    { id: "u1", displayName: "Ada Lovelace" },
    { id: "u2", displayName: "Bob Kahn" },
  ].map((person): [string, Collaborator] => [person.id, person]),
);

/** A group's key as its reader reads it. */
function labelOf(key: string | null, fieldType: string | null): string {
  const Label = () => useKeyLabel(people)(key, fieldType);
  return renderToStaticMarkup(
    createElement(I18nProvider, { i18n }, createElement(Label)),
  );
}

describe("a group's key", () => {
  it("names people, several in one group, and one who is not known as such", () => {
    expect(labelOf("u1", "user")).toBe("Ada Lovelace");
    expect(labelOf("u2, u1", "user")).toBe("Bob Kahn, Ada Lovelace");
    expect(labelOf("u9", "user")).toBe("?");
    // The same text in another field is text.
    expect(labelOf("u1", "text")).toBe("u1");
  });

  it("names the rows that hold nothing, whatever the field", () => {
    expect(labelOf(null, "user")).toBe("No value");
    expect(labelOf(null, "text")).toBe("No value");
    // A text that says the same as the server once did is a text.
    expect(labelOf("(vide)", "text")).toBe("(vide)");
  });
});

describe("a widget whose groups are people", () => {
  it("reads their names for a chart or a pivot table of people only", () => {
    expect(
      groupsPeople({
        kind: "chart",
        keyTypes: { category: "date", series: "user" },
      }),
    ).toBe(true);
    expect(
      groupsPeople({ kind: "pivot", keyTypes: { row: "user", column: null } }),
    ).toBe(true);
    expect(
      groupsPeople({
        kind: "chart",
        keyTypes: { category: "text", series: null },
      }),
    ).toBe(false);
    expect(groupsPeople({ kind: "metric" })).toBe(false);
    expect(groupsPeople(undefined)).toBe(false);
  });
});
