import { describe, expect, it } from "vitest";
import { isTimeZone } from "./field-config";
import { ORACLE } from "./query/dialect-oracle";
import { windowsZone } from "./query/dialect-sqlserver";
import { MARIADB, MYSQL, POSTGRES } from "./query/dialect";
import { throughZone } from "./query/zone-history";
import {
  currentZone,
  earlierZone,
  formerZones,
  isFormerZone,
} from "./time-zones";

/** The offset a zone has at an instant, as this process's data gives it. */
function offset(zone: string, at: Date): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: zone,
    timeZoneName: "longOffset",
  }).formatToParts(at);
  return parts.find((part) => part.type === "timeZoneName")?.value ?? "";
}

describe("a time zone's former names", () => {
  it("each say the zone they are read under, in every season since 1995", () => {
    const seasons = [1995, 2005, 2015, 2025].flatMap((year) =>
      [0, 3, 6, 9].map((month) => new Date(Date.UTC(year, month, 15))),
    );
    expect(formerZones().length).toBeGreaterThan(100);
    for (const former of formerZones()) {
      const current = currentZone(former);
      expect(current, former).not.toBe(former);
      expect(isFormerZone(current), current).toBe(false);
      for (const at of seasons) {
        expect(offset(former, at), `${former} ${at.toISOString()}`).toBe(
          offset(current, at),
        );
      }
    }
  });

  it("are zones as the current ones are, and a name no zone had is none", () => {
    for (const zone of ["Asia/Calcutta", "EST5EDT", "NZ-CHAT", "GB", "CET"]) {
      expect(isTimeZone(zone), zone).toBe(true);
    }
    expect(isFormerZone("Asia/Kolkata")).toBe(false);
    expect(isTimeZone("EST6EDT")).toBe(false);
    expect(isTimeZone("constructor")).toBe(false);
    expect(currentZone("Europe/Paris")).toBe("Europe/Paris");
  });

  it("reach each engine as its own files name the zone", () => {
    expect(POSTGRES.zone("Asia/Calcutta")).toBe("Asia/Kolkata");
    expect(MYSQL.zone("CET")).toBe("Europe/Brussels");
    expect(MARIADB.zone("Europe/Paris")).toBe("Europe/Paris");
    // Oracle's keep every former name, and may lack a new one.
    expect(ORACLE.zone("Asia/Calcutta")).toBe("Asia/Calcutta");
    // Windows names a zone once, whichever name the browser has for it.
    for (const zone of ["Asia/Calcutta", "Asia/Kolkata"]) {
      expect(windowsZone(zone)).toBe("India Standard Time");
    }
    for (const zone of ["Europe/Kiev", "Europe/Kyiv"]) {
      expect(windowsZone(zone)).toBe("FLE Standard Time");
    }
    expect(windowsZone("America/Buenos_Aires")).toBe("Argentina Standard Time");
    expect(windowsZone("America/Ciudad_Juarez")).toBe(
      windowsZone("America/Ojinaga"),
    );
    expect(() => windowsZone("Mars/Base")).toThrow();
  });

  it("are asked too of a server that may not know a zone\u2019s new name", () => {
    expect(earlierZone("Europe/Kiev")).toBe("Europe/Kiev");
    expect(earlierZone("Asia/Calcutta")).toBeUndefined();
    const through = (named: string) => `convert_tz(x, '+00:00', ${named})`;
    expect(throughZone("Europe/Kyiv", through)).toBe(
      "coalesce(convert_tz(x, '+00:00', 'Europe/Kyiv'), convert_tz(x, '+00:00', 'Europe/Kiev'))",
    );
    expect(throughZone("Asia/Calcutta", through)).toBe(
      "convert_tz(x, '+00:00', 'Asia/Kolkata')",
    );
  });
});
