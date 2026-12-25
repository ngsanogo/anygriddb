import { describe, expect, it } from "vitest";
import {
  eventView,
  missingOptions,
  newTableColumns,
} from "./import-options.js";

describe("missingOptions", () => {
  it("adds unknown values once, ignoring case", () => {
    const added = missingOptions(
      [{ name: "Ouvert", color: "gray" }],
      ["ouvert", "Fermé", "fermé", ""],
      false,
    );
    expect(added.map((option) => option.name)).toEqual(["Fermé"]);
  });

  it("splits lists for multiple selects and stops at 200 options", () => {
    expect(
      missingOptions([], ["a, b", "b;c"], true).map((o) => o.name),
    ).toEqual(["a", "b", "c"]);
    // An item in quotes, as an export writes one holding a separator.
    expect(
      missingOptions([], ['"a,b", c', '"x;y"', '"""q"""'], true).map(
        (o) => o.name,
      ),
    ).toEqual(["a,b", "c", "x;y", '"q"']);
    const many = Array.from({ length: 250 }, (_, i) => `v${i}`);
    expect(missingOptions([], many, false)).toHaveLength(200);
  });
});

describe("newTableColumns", () => {
  it("builds definitions with the options found in the file", () => {
    const columns = newTableColumns(
      [
        { source: 0, create: { label: "Nom", fieldType: "text" } },
        { source: 1, create: { label: "Statut", fieldType: "single_select" } },
      ],
      new Map([[1, missingOptions([], ["Ouvert", "Fermé", "ouvert"], false)]]),
    );
    expect(columns[0]).toEqual({ label: "Nom", fieldType: "text" });
    expect(columns[1]?.config).toEqual({
      options: [
        { name: "Ouvert", color: expect.any(String) },
        { name: "Fermé", color: expect.any(String) },
      ],
    });
  });

  it("gives a select a first option until the file is read", () => {
    const columns = newTableColumns([
      { source: 0, create: { label: "S", fieldType: "single_select" } },
    ]);
    expect(columns[0]?.config).toEqual({
      options: [{ name: "Option", color: "gray" }],
    });
  });
});

describe("eventView", () => {
  const column = (source: number, fieldType: "date" | "datetime" | "text") => ({
    source,
    create: { label: `Column ${String(source)}`, fieldType },
  });

  it("runs from the field events start in to the one they end in", () => {
    expect(
      eventView(
        [column(2, "datetime"), column(0, "text"), column(1, "datetime")],
        ["fin", "titre", "debut"],
      ),
    ).toEqual({ startColumn: "debut", endColumn: "fin" });
    expect(eventView([column(1, "date")], ["day"])).toEqual({
      startColumn: "day",
    });
    expect(
      eventView([column(1, "date"), column(2, "text")], ["day", "end"]),
    ).toEqual({ startColumn: "day" });
  });

  it("is none without a start kept as a date", () => {
    expect(eventView([column(2, "date")], ["end"])).toBeUndefined();
    expect(
      eventView([column(1, "text"), column(2, "date")], ["start", "end"]),
    ).toBeUndefined();
  });
});
