import { describe, expect, it } from "vitest";
import { axisFormat, durationAxis } from "./axis-format";

/** Intl parts a number with narrow and no-break spaces: read as one kind. */
const plain = (text: string) => text.replace(/\s/g, " ");

describe("axisFormat", () => {
  it("writes a field of euros with its currency, short past ten thousand", () => {
    const format = axisFormat(
      "fr-FR",
      { style: "currency", currency: "EUR", precision: 2 },
      false,
    );
    expect(plain(format(500))).toBe("500 €");
    expect(plain(format(0.5))).toBe("0,5 €");
    expect(plain(format(12_500))).toBe("12,5 k €");
  });

  it("writes a count as a number, whatever the field", () => {
    const format = axisFormat("en-GB", undefined, false);
    expect(format(500)).toBe("500");
    expect(format(12_500)).toBe("12.5k");
  });

  it("signs a share of rows and a field of percentages", () => {
    expect(axisFormat("en-GB", undefined, true)(40)).toBe("40 %");
    expect(axisFormat("en-GB", { style: "percent" }, false)(40)).toBe("40 %");
  });

  it("leaves out a currency Intl does not take", () => {
    const format = axisFormat(
      "en-GB",
      { style: "currency", currency: "euro" },
      false,
    );
    expect(format(500)).toBe("500");
  });
});

describe("durationAxis", () => {
  const HOUR = 3_600;
  const DAY = 24 * HOUR;

  it("goes by minutes, by hours, then by days", () => {
    expect(durationAxis(200, 5)).toEqual({ interval: 60, max: 240 });
    expect(durationAxis(3 * HOUR, 5)).toEqual({
      interval: HOUR,
      max: 3 * HOUR,
    });
    expect(durationAxis(3.5 * HOUR, 2)).toEqual({
      interval: 2 * HOUR,
      max: 4 * HOUR,
    });
    expect(durationAxis(41 * DAY, 5)).toEqual({
      interval: 10 * DAY,
      max: 50 * DAY,
    });
  });

  it("stands with nothing to measure", () => {
    expect(durationAxis(0, 5)).toEqual({ interval: 60, max: 60 });
  });

  it("goes below zero by the same steps when a duration is negative", () => {
    expect(durationAxis(0, 5, -200)).toEqual({
      interval: 60,
      min: -240,
      max: 0,
    });
    expect(durationAxis(3_600, 5, -7_200)).toEqual({
      interval: 1_800,
      min: -7_200,
      max: 3_600,
    });
  });
});
