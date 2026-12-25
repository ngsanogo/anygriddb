import { EXTENSION_PROTOCOL, type InstalledExtension } from "@tableurdb/core";
import { describe, expect, it } from "vitest";
import {
  contextMessage,
  requestFrom,
  rowsMessage,
  shownTheme,
} from "./extension-frame";

/** Two windows, as the browser names the sender of a message. */
const FRAME = { name: "frame" } as unknown as MessageEventSource;
const OTHER = { name: "other" } as unknown as MessageEventSource;

const ready = { tableurdb: EXTENSION_PROTOCOL, type: "ready" };

describe("a message taken from a frame", () => {
  it("is one this widget's frame sent, from a page without an origin", () => {
    expect(
      requestFrom({ source: FRAME, origin: "null", data: ready }, FRAME),
    ).toEqual(ready);
    const open = {
      tableurdb: EXTENSION_PROTOCOL,
      type: "open",
      rowId: "5f0c1e9a-8a0b-4c57-9d44-2f6a3a1b7c10",
    };
    expect(
      requestFrom({ source: FRAME, origin: "null", data: open }, FRAME),
    ).toEqual(open);
  });

  it("is not one another window sent, this page included", () => {
    expect(
      requestFrom({ source: OTHER, origin: "null", data: ready }, FRAME),
    ).toBe(null);
    expect(
      requestFrom({ source: null, origin: "null", data: ready }, FRAME),
    ).toBe(null);
    // A frame not drawn yet has no window: nothing is its message.
    expect(
      requestFrom({ source: null, origin: "null", data: ready }, null),
    ).toBe(null);
  });

  it("is not one a page with an origin sent, were the frame led to it", () => {
    for (const origin of ["https://grid.example.org", "https://example.net"]) {
      expect(requestFrom({ source: FRAME, origin, data: ready }, FRAME)).toBe(
        null,
      );
    }
  });

  it("is not one this exchange does not know", () => {
    for (const data of [
      null,
      "ready",
      { type: "ready" },
      { tableurdb: 2, type: "ready" },
      { tableurdb: EXTENSION_PROTOCOL, type: "write", rowId: "x" },
      { tableurdb: EXTENSION_PROTOCOL, type: "open" },
      { tableurdb: EXTENSION_PROTOCOL, type: "open", rowId: "" },
      { tableurdb: EXTENSION_PROTOCOL, type: "open", rowId: 5 },
      { tableurdb: EXTENSION_PROTOCOL, type: "open", rowId: "r".repeat(201) },
      { tableurdb: EXTENSION_PROTOCOL, type: "ready", more: true },
    ]) {
      expect(requestFrom({ source: FRAME, origin: "null", data }, FRAME)).toBe(
        null,
      );
    }
  });
});

describe("what a frame is told", () => {
  const extension: InstalledExtension = {
    id: "gauge",
    name: "Gauge",
    version: "1.2.0",
    entry: "index.html",
    reads: "rows",
    options: [
      { key: "unit", label: "Unit" },
      { key: "goal", label: "Goal" },
    ],
  };

  it("says where it is drawn, and the options its extension asks for", () => {
    expect(
      contextMessage({
        extension,
        title: "Weight",
        locale: "fr-FR",
        theme: "dark",
        // `zoom` is kept from another extension; `goal` was never typed.
        options: { unit: "kg", zoom: "4" },
      }),
    ).toEqual({
      tableurdb: EXTENSION_PROTOCOL,
      type: "context",
      extension: { id: "gauge", version: "1.2.0" },
      title: "Weight",
      locale: "fr-FR",
      theme: "dark",
      reads: "rows",
      options: { unit: "kg" },
    });
  });

  it("tells no option that was not typed, whatever its name", () => {
    const message = contextMessage({
      extension: {
        ...extension,
        options: [{ key: "constructor", label: "Maker" }],
      },
      title: "Weight",
      locale: "en-GB",
      theme: "light",
      options: {},
    });
    expect(message).toMatchObject({ type: "context", options: {} });
    // What is told is told by a message: nothing in it but data.
    expect(() => structuredClone(message)).not.toThrow();
  });

  it("gives the view's fields, and of each row those alone", () => {
    const columns = [
      { name: "name", label: "Name", fieldType: "text", isPrimary: true },
      { name: "amount", label: "Amount", fieldType: "number" },
    ];
    const message = rowsMessage({
      columns,
      rows: [
        {
          id: "r1",
          name: "Ada",
          amount: "12.50",
          // Hidden by the view, and what the instance keeps of a row.
          salary: "9000",
          tableurdb_seq: 4,
          tableurdb_formats: { name: "bold" },
        },
        { id: "r2", name: "Bo" },
      ],
      total: 2,
      text: (value, column) =>
        typeof value === "string" ? `${column.label}: ${value}` : "",
    });
    expect(message).toEqual({
      tableurdb: EXTENSION_PROTOCOL,
      type: "rows",
      fields: [
        { name: "name", label: "Name", type: "text" },
        { name: "amount", label: "Amount", type: "number" },
      ],
      rows: [
        {
          id: "r1",
          cells: {
            name: { value: "Ada", text: "Name: Ada" },
            amount: { value: "12.50", text: "Amount: 12.50" },
          },
        },
        {
          id: "r2",
          cells: {
            name: { value: "Bo", text: "Name: Bo" },
            amount: { value: null, text: "" },
          },
        },
      ],
      more: false,
    });
    expect(JSON.stringify(message)).not.toContain("9000");
    expect(JSON.stringify(message)).not.toContain("tableurdb_");
  });

  it("reads a field named as something every object answers for as empty", () => {
    const message = rowsMessage({
      columns: [{ name: "constructor", label: "Maker", fieldType: "text" }],
      rows: [{ id: "r1" }],
      total: null,
      text: (value) => (value === null ? "" : "something"),
    });
    expect(message).toMatchObject({
      rows: [{ id: "r1", cells: { constructor: { value: null, text: "" } } }],
    });
  });

  it("says when the view holds more rows than it gives", () => {
    const more = (total: number | null | undefined) => {
      const message = rowsMessage({
        columns: [],
        rows: [{ id: "r1" }, { id: "r2" }],
        total,
        text: () => "",
      });
      return message.type === "rows" && message.more;
    };
    expect(more(3)).toBe(true);
    expect(more(2)).toBe(false);
    expect(more(null)).toBe(false);
    expect(more(undefined)).toBe(false);
  });

  it("names the theme the page is drawn in", () => {
    expect(shownTheme({ dataset: { theme: "dark" } })).toBe("dark");
    expect(shownTheme({ dataset: { theme: "light" } })).toBe("light");
    expect(shownTheme({ dataset: {} })).toBe("light");
  });
});
