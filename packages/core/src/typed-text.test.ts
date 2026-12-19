import { describe, expect, it } from "vitest";
import {
  isAmbiguousDate,
  isAmbiguousNumber,
  isAmbiguousPoint,
  readDayText,
  readNumberText,
} from "./typed-text";

describe("readNumberText", () => {
  it("reads `1,234` by the mark it is given, and not without one", () => {
    expect(readNumberText("1,234", ".")).toBe("1234");
    expect(readNumberText("1,234", ",")).toBe("1.234");
    expect(readNumberText("1,234")).toBeUndefined();
    // Two digits before the comma read two ways as well; a zero first, one.
    expect(readNumberText("10,123")).toBeUndefined();
    expect(readNumberText("10,123", ".")).toBe("10123");
    expect(readNumberText("0,123")).toBe("0.123");
  });

  it("takes groups only where each holds three digits", () => {
    expect(readNumberText("1,234.5")).toBe("1234.5");
    expect(readNumberText("1.234,5")).toBe("1234.5");
    expect(readNumberText("1,23.45")).toBeUndefined();
    expect(readNumberText("1.23,45")).toBeUndefined();
  });

  it("reads a sign apart from its number, and runs of spaces as one", () => {
    expect(readNumberText("- 5")).toBe("-5");
    expect(readNumberText("+ 5")).toBe("5");
    expect(readNumberText("1  234")).toBe("1234");
    expect(readNumberText("-")).toBeUndefined();
  });
});

describe("isAmbiguousNumber and isAmbiguousPoint", () => {
  it("tells a number that only its decimal mark settles", () => {
    expect(isAmbiguousNumber("1,234")).toBe(true);
    expect(isAmbiguousNumber("1,5")).toBe(false);
    expect(isAmbiguousNumber("1,2,3")).toBe(false);
    expect(isAmbiguousNumber("1.234")).toBe(false);
  });

  it("tells `1.234`, which a comma's language reads as a thousand and more", () => {
    expect(isAmbiguousPoint("1.234")).toBe(true);
    expect(isAmbiguousPoint("-1.234")).toBe(true);
    expect(isAmbiguousPoint("1.5")).toBe(false);
    expect(isAmbiguousPoint("1234")).toBe(false);
  });
});

describe("readDayText", () => {
  it("reads a day with the spaces around and inside it", () => {
    expect(readDayText(" 2026-01-10 ")).toBe("2026-01-10");
    expect(readDayText("10  January 2026")).toBe("2026-01-10");
  });

  it.each([
    ["14 March 2026", "14 mars 2026", "14. März 2026", "14 de marzo de 2026"],
    ["March 14, 2026", "14 Mrz 2026", "14 mar. 2026", "14 de março de 2026"],
  ])("reads a month in each of five languages: %s, %s, %s, %s", (...days) => {
    for (const day of days) expect(readDayText(day), day).toBe("2026-03-14");
  });

  it("reads the first of a month as each language writes it, and no word for a month", () => {
    for (const day of [
      "1st May 2026",
      "1er mai 2026",
      "1. Mai 2026",
      "1.º de maio de 2026",
      "1º de mayo de 2026",
    ]) {
      expect(readDayText(day), day).toBe("2026-05-01");
    }
    for (const day of ["1 de 2026", "1. Montag 2026", "31 de abril de 2026"]) {
      expect(readDayText(day), day).toBeUndefined();
    }
  });

  it("gives every language the twelve months, long and short", () => {
    for (const tag of ["en-GB", "fr-FR", "de-DE", "es-ES", "pt-PT"]) {
      for (const month of ["long", "short"] as const) {
        const write = new Intl.DateTimeFormat(tag, { month, timeZone: "UTC" });
        for (let at = 0; at < 12; at += 1) {
          const name = write.format(Date.UTC(2026, at, 15));
          expect(readDayText(`15 ${name} 2026`), `${tag} ${name}`).toBe(
            `2026-${String(at + 1).padStart(2, "0")}-15`,
          );
        }
      }
    }
  });

  it("takes the one reading a day in numbers has, and none of two", () => {
    expect(readDayText("13/04/2026")).toBe("2026-04-13");
    expect(readDayText("04/13/2026")).toBe("2026-04-13");
    expect(readDayText("04/04/2026")).toBe("2026-04-04");
    expect(readDayText("03/04/2026")).toBeUndefined();
    expect(readDayText("03/04/2026", "day-first")).toBe("2026-04-03");
    expect(readDayText("03/04/2026", "month-first")).toBe("2026-03-04");
  });

  it("tells a day in numbers that reads as two different days", () => {
    expect(isAmbiguousDate("03/04/2026 10:00")).toBe(true);
    expect(isAmbiguousDate(" 03/04/2026")).toBe(true);
    expect(isAmbiguousDate("13/04/2026")).toBe(false);
    expect(isAmbiguousDate("04/04/2026")).toBe(false);
  });
});
