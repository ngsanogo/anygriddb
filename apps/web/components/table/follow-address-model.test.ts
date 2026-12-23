import { createAutomationInputSchema } from "@tableurdb/core";
import { describe, expect, it } from "vitest";
import { followedAutomation, followKey } from "./follow-address-model";

const FIELDS = [
  { header: "Ref", column: "ref" },
  { header: "identifier", column: "identifier" },
];

describe("followKey", () => {
  it("takes the column the import found its rows by", () => {
    expect(followKey(FIELDS, "Ref")).toBe("ref");
  });

  it("leaves the choice to the person when nothing says it", () => {
    expect(followKey(FIELDS, undefined)).toBe("");
    expect(followKey(FIELDS, "Gone")).toBe("");
  });
});

describe("followedAutomation", () => {
  const made = (
    every: "day" | "week",
    url: string,
    gone: "stay" | "trash" = "stay",
  ) =>
    followedAutomation({
      name: (host) => `Follow ${host}`,
      address: { url, sheet: "Stock" },
      fields: FIELDS,
      key: "ref",
      reading: { addOptions: false, decimalMark: ",", locale: "fr" },
      gone,
      every,
      now: new Date(2026, 5, 3, 8, 5),
      timeZone: "Europe/Paris",
    });

  it("makes what the server takes, read at the minute it was made", () => {
    const automation = made("week", "https://files.example.org/stock.xlsx?k=1");
    expect(automation).toMatchObject({
      name: "Follow files.example.org",
      trigger: { every: "week", at: "08:05", weekday: 3 },
      actions: [{ key: "ref", sheet: "Stock", decimalMark: "," }],
    });
    expect(
      createAutomationInputSchema.safeParse({
        tableId: "11111111-1111-4111-8111-111111111111",
        ...automation,
      }).success,
    ).toBe(true);
  });

  it("takes out what left the file only when asked", () => {
    const url = "https://files.example.org/stock.csv";
    expect(made("day", url).actions[0]).not.toHaveProperty("gone");
    expect(made("day", url, "trash").actions[0]?.gone).toBe("trash");
  });

  it("names the host of a calendar's own address", () => {
    const automation = made("day", "webcal://calendar.example.org/team.ics");
    expect(automation.name).toBe("Follow calendar.example.org");
    expect(automation.trigger).not.toHaveProperty("weekday");
  });
});
