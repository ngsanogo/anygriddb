import { CalendarDate, getLocalTimeZone } from "@anygriddb/ui";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dateFieldLocale,
  dateFormatOf,
  editZone,
  formInstant,
  fromDateValue,
  sameDate,
  startingPoint,
  toDateValue,
} from "./dates";
import type { CatalogColumn } from "./types";

describe("a date field's settings", () => {
  it("reads a field's date settings, and none when it has none", () => {
    const column = (config: object) => ({ config }) as unknown as CatalogColumn;
    expect(
      dateFormatOf(column({ date: { format: "iso", timeZone: "UTC" } })),
    ).toEqual({ format: "iso", timeZone: "UTC" });
    expect(dateFormatOf(column({}))).toEqual({});
  });

  it("orders a date's parts as its field writes them, in the reader's language", () => {
    expect(dateFieldLocale("fr", "us")).toBe("en-US");
    expect(dateFieldLocale("en", "us")).toBe("en-US");
    expect(dateFieldLocale("fr", "iso")).toBe("fr-CA");
    expect(dateFieldLocale("en", "iso")).toBe("en-CA");
    expect(dateFieldLocale("fr", "eu")).toBe("fr-FR");
    expect(dateFieldLocale("en")).toBe("en-GB");
    expect(dateFieldLocale("de")).toBe("de-DE");
    expect(dateFieldLocale("es")).toBe("es-ES");
    expect(dateFieldLocale("pt")).toBe("pt-PT");
    expect(dateFieldLocale("de", "iso")).toBe("en-CA");
    expect(dateFieldLocale("es", "us")).toBe("en-US");
  });

  it("edits an instant in its field's zone, else the reader's", () => {
    expect(editZone({ timeZone: "Asia/Kolkata" })).toBe("Asia/Kolkata");
    expect(editZone({})).toBe(getLocalTimeZone());
  });
});

describe("a cell's date as a field's, and back", () => {
  it("reads a day as the day it names, whatever follows it", () => {
    expect(toDateValue("2026-03-14", false, "UTC")?.toString()).toBe(
      "2026-03-14",
    );
    expect(
      toDateValue(
        "2026-03-14T23:30:00Z",
        false,
        "Pacific/Auckland",
      )?.toString(),
    ).toBe("2026-03-14");
  });

  it("reads an instant in the zone it is shown in", () => {
    const shown = toDateValue("2026-03-14T23:30:00Z", true, "Europe/Paris");
    expect(shown?.toString()).toBe("2026-03-15T00:30:00+01:00[Europe/Paris]");
    expect(fromDateValue(shown ?? null, true)).toBe("2026-03-14T23:30:00.000Z");
    expect(fromDateValue(shown ?? null, false)).toBe("2026-03-15");
  });

  it("reads a time written without its zone in the field's zone", () => {
    expect(
      toDateValue("2026-03-14T10:00", true, "Europe/Paris")?.toString(),
    ).toBe("2026-03-14T10:00:00+01:00[Europe/Paris]");
    expect(
      toDateValue("2026-03-14T10:00:00.250", true, "UTC")?.toString(),
    ).toBe("2026-03-14T10:00:00+00:00[UTC]");
    expect(formInstant("2026-03-14T10:00", "America/New_York")).toBe(
      "2026-03-14T14:00:00.000Z",
    );
  });

  it("reads nothing from what is no date", () => {
    expect(toDateValue(null, false, "UTC")).toBeNull();
    expect(toDateValue(20260314, true, "UTC")).toBeNull();
    expect(toDateValue("", true, "UTC")).toBeNull();
    expect(toDateValue("someday", false, "UTC")).toBeNull();
    expect(toDateValue("someday", true, "UTC")).toBeNull();
    expect(toDateValue("2026-02-30", false, "UTC")).toBeNull();
    expect(formInstant("someday", "UTC")).toBeUndefined();
    expect(fromDateValue(null, true)).toBeNull();
  });

  it("writes a day picked for a date and time as its midnight where the reader is", () => {
    const day = new CalendarDate(2026, 3, 14);
    expect(fromDateValue(day, false)).toBe("2026-03-14");
    expect(fromDateValue(day, true)).toBe(new Date(2026, 2, 14).toISOString());
  });
});

describe("whether a cell keeps its date", () => {
  it("compares days by the day, and instants by the moment", () => {
    expect(sameDate("2026-03-14T08:00:00Z", "2026-03-14", false)).toBe(true);
    expect(sameDate("2026-03-14", "2026-03-15", false)).toBe(false);
    expect(
      sameDate("2026-03-14T10:00:00Z", "2026-03-14T11:00:00+01:00", true),
    ).toBe(true);
    expect(
      sameDate("2026-03-14T10:00:00Z", "2026-03-14T10:00:00+01:00", true),
    ).toBe(false);
  });

  it("takes an empty cell as no date", () => {
    expect(sameDate("", null, false)).toBe(true);
    expect(sameDate(null, null, true)).toBe(true);
    expect(sameDate(7, null, true)).toBe(true);
    expect(sameDate("", "2026-03-14", false)).toBe(false);
    expect(sameDate("2026-03-14", null, false)).toBe(false);
  });
});

describe("where an empty date and time starts", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts at this hour, in the field's zone", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-14T10:37:12.345Z"));
    expect(startingPoint("UTC").toString()).toBe(
      "2026-03-14T10:00:00+00:00[UTC]",
    );
    expect(startingPoint("Asia/Kolkata").toString()).toBe(
      "2026-03-14T16:00:00+05:30[Asia/Kolkata]",
    );
  });
});
