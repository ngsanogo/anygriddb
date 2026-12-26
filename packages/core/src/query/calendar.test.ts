import { describe, expect, it } from "vitest";
import { staysInCalendar } from "./calendar";
import { MARIADB, MYSQL, POSTGRES } from "./dialect";
import { ORACLE } from "./dialect-oracle";
import { SQLSERVER } from "./dialect-sqlserver";

/** What the condition answers for a date and an amount, worked out here. */
function stays(date: string, amount: number, unit: "year" | "month" | "day") {
  const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
  const at = new Date(Date.UTC(2000, month - 1, day));
  at.setUTCFullYear(year);
  const first = new Date(Date.UTC(2000, 0, 1));
  first.setUTCFullYear(1);
  const text = staysInCalendar(
    {
      year: String(year),
      month: String(month),
      seconds: String((at.getTime() - first.getTime()) / 1000),
    },
    String(amount),
    unit,
  );
  const parts = /^(.*) between (\d+) and (\d+)$/.exec(text);
  const sum = (parts?.[1] ?? "").split(" + ").reduce((total, term) => {
    const factors = term.split(" * ").map(Number);
    return total + factors.reduce((product, factor) => product * factor, 1);
  }, 0);
  return sum >= Number(parts?.[2]) && sum <= Number(parts?.[3]);
}

describe("a date's sum", () => {
  it("stays in the years 1 to 9999, to the last day of each end", () => {
    expect(stays("9999-12-30", 1, "day")).toBe(true);
    expect(stays("9999-12-31", 1, "day")).toBe(false);
    expect(stays("0001-01-02", -1, "day")).toBe(true);
    expect(stays("0001-01-01", -1, "day")).toBe(false);
    expect(stays("9999-11-30", 1, "month")).toBe(true);
    expect(stays("9999-12-01", 1, "month")).toBe(false);
    expect(stays("0001-02-01", -1, "month")).toBe(true);
    expect(stays("0001-01-31", -1, "month")).toBe(false);
    expect(stays("2026-01-15", 7973, "year")).toBe(true);
    expect(stays("2026-01-15", 7974, "year")).toBe(false);
    expect(stays("2026-01-15", -2025, "year")).toBe(true);
    expect(stays("2026-01-15", -2026, "year")).toBe(false);
  });

  it("is asked for where the engine raises, and only there", () => {
    for (const d of [POSTGRES, SQLSERVER, ORACLE]) {
      for (const unit of ["year", "month", "day", "second"] as const) {
        const date = unit !== "second";
        expect(d.addUnit("d", "n", unit, date), `${d.name} ${unit}`).toMatch(
          /^\(case when .+ between .+ then .+ end\)$/,
        );
      }
    }
    // These two answer a blank by themselves.
    for (const d of [MYSQL, MARIADB]) {
      expect(d.addUnit("d", "n", "year", true)).not.toContain("case");
    }
  });
});
