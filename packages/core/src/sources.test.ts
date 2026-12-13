import { describe, expect, it } from "vitest";
import { namedRefusal } from "./errors.js";
import {
  DEFAULT_SOURCE_PORTS,
  hostSchema,
  isCopySourceEngine,
  isDeprecatedSourceEngine,
  pemCertificateSchema,
  sourceDatabaseField,
  sourceInputSchema,
  sourceUpdateSchema,
} from "./sources.js";

describe("sourceInputSchema", () => {
  const base = {
    name: "ERP",
    engine: "postgres" as const,
    host: "db.example",
    port: 5432,
    database: "app",
    username: "reader",
    password: "secret-password",
  };

  it("defaults allowPlaintext to false and accepts an opt-in", () => {
    expect(sourceInputSchema.parse(base).allowPlaintext).toBe(false);
    expect(
      sourceInputSchema.parse({ ...base, allowPlaintext: true }).allowPlaintext,
    ).toBe(true);
  });

  it("refuses a certificate that is not PEM, and says it is the certificate", () => {
    const refused = sourceInputSchema.safeParse({
      ...base,
      tlsCa: "not a certificate",
    });
    expect(refused.success).toBe(false);
    expect(namedRefusal(refused.error)?.code).toBe("invalid_certificate");
  });
});

describe("sourceUpdateSchema", () => {
  const id = "0b5c4f3e-8a5e-4c43-9f61-2d4b8d1c7a10";

  it("changes only what it names, with no default filled in", () => {
    const parsed = sourceUpdateSchema.parse({ id, name: "Renamed" });
    expect(parsed).toEqual({ id, name: "Renamed" });
  });

  it("takes plaintext asked, and refuses what a source does not hold", () => {
    expect(
      sourceUpdateSchema.parse({ id, allowPlaintext: true }).allowPlaintext,
    ).toBe(true);
    expect(sourceUpdateSchema.safeParse({ id, colour: "red" }).success).toBe(
      false,
    );
  });
});

describe("a source's host", () => {
  it.each([
    ["DB.Example.org", "db.example.org"],
    [" db-1.example.org ", "db-1.example.org"],
    ["[2001:DB8::1]", "2001:db8::1"],
    ["192.0.2.10", "192.0.2.10"],
    ["db_1", "db_1"],
  ])("reads %j as %j", (typed, read) => {
    expect(hostSchema.parse(typed)).toBe(read);
  });

  // An allowed domain is matched by its end: what comes before the host,
  // or after it, would take a driver somewhere else.
  it.each([
    "attacker.invalid@db.example.org",
    "attacker.invalid/db.example.org",
    "@db.example.org",
    "db.example.org/",
    "db.example.org?",
    "https://db.example.org",
    "db .example.org",
    "   ",
    "a".repeat(254),
  ])("refuses %j", (host) => {
    expect(hostSchema.safeParse(host).success).toBe(false);
  });
});

describe("a source's fields", () => {
  const base = {
    name: "ERP",
    engine: "postgres" as const,
    host: "db.example",
    port: 5432,
    database: "app",
    username: "reader",
    password: "secret-password",
  };
  const pem =
    "-----BEGIN CERTIFICATE-----\nMIIBkTCB+wIJAKHBfpegPjMCMA0GCSqGSIb3\n-----END CERTIFICATE-----";
  const taken = (fields: Record<string, unknown>) =>
    sourceInputSchema.parse({ ...base, ...fields });
  const refused = (fields: Record<string, unknown>) =>
    expect(sourceInputSchema.safeParse({ ...base, ...fields }).success).toBe(
      false,
    );

  it("reads its names without their spaces, and its zone as UTC unless told", () => {
    expect(
      taken({
        name: " ERP ",
        database: " app ",
        username: " reader ",
        sideSchema: " anygrid ",
      }),
    ).toMatchObject({
      name: "ERP",
      database: "app",
      username: "reader",
      sideSchema: "anygrid",
      timeZone: "UTC",
      connectionLimit: 5,
      queryTimeoutMs: 15_000,
    });
    expect(taken({ timeZone: "Europe/Paris" }).timeZone).toBe("Europe/Paris");
    refused({ timeZone: "+05:00" });
    refused({ timeZone: `Europe/${"x".repeat(58)}` });
  });

  it("takes each number and text up to its bound, and not past it", () => {
    for (const fields of [
      { port: 1 },
      { port: 65_535 },
      { connectionLimit: 1 },
      { connectionLimit: 50 },
      { queryTimeoutMs: 1_000 },
      { queryTimeoutMs: 300_000 },
      { database: "d".repeat(4_096) },
      { username: "u".repeat(128) },
      { password: "p".repeat(1_024) },
      { replicaPassword: "p".repeat(1_024) },
      { replicaPort: 1, replicaDatabase: "d".repeat(4_096) },
      { replicaPort: 65_535, replicaUsername: "u".repeat(128) },
    ]) {
      expect(taken(fields)).toMatchObject(fields);
    }
    expect(
      taken({ replicaDatabase: " app ", replicaUsername: " reader " }),
    ).toMatchObject({ replicaDatabase: "app", replicaUsername: "reader" });
    for (const fields of [
      { port: 0 },
      { port: 65_536 },
      { connectionLimit: 0 },
      { connectionLimit: 51 },
      { queryTimeoutMs: 999 },
      { queryTimeoutMs: 300_001 },
      { database: "d".repeat(4_097) },
      { database: "   " },
      { username: "u".repeat(129) },
      { username: "   " },
      { password: "p".repeat(1_025) },
      { replicaPassword: "p".repeat(1_025) },
      { replicaPort: 0 },
      { replicaPort: 65_536 },
      { replicaDatabase: "d".repeat(4_097) },
      { replicaUsername: "u".repeat(129) },
    ]) {
      refused(fields);
    }
  });

  it("names a side schema as an identifier, and nothing that leaves it", () => {
    for (const sideSchema of ["_side_2", `a${"b".repeat(62)}`, null]) {
      expect(taken({ sideSchema }).sideSchema).toBe(sideSchema);
    }
    for (const sideSchema of [
      "side;drop",
      "1side",
      "side-x",
      '"side"',
      "side schema",
      `a${"b".repeat(63)}`,
    ]) {
      refused({ sideSchema });
    }
  });

  it("holds a replica's host to the same rule as the primary's", () => {
    expect(taken({ replicaHost: "Replica.Example.org" }).replicaHost).toBe(
      "replica.example.org",
    );
    refused({ replicaHost: "attacker.invalid@replica.example.org" });
  });

  it("takes a certificate or a chain of them, pasted as PEM, and nothing around", () => {
    for (const tlsCa of [pem, `  ${pem}\n`, `${pem}\n${pem}`]) {
      expect(taken({ tlsCa }).tlsCa).toBe(tlsCa.trim());
    }
    for (const tlsCa of [
      `text ${pem}`,
      `${pem} text`,
      `${pem}text`,
      `${pem}\ntext`,
      "-----BEGIN CERTIFICATE----------END CERTIFICATE-----",
    ]) {
      expect(pemCertificateSchema.safeParse(tlsCa).success).toBe(false);
    }
    expect(
      pemCertificateSchema.safeParse(
        pem.replace("MIIB", "M".repeat(65_536 - pem.length + 5)),
      ).success,
    ).toBe(false);
  });
});

describe("an engine's own words", () => {
  it("names its database field, its port, and whether it is read from a copy", () => {
    expect(sourceDatabaseField("oracle")).toBe("service");
    expect(sourceDatabaseField("opensearch")).toBe("indices");
    expect(sourceDatabaseField("mysql")).toBe("database");
    expect(DEFAULT_SOURCE_PORTS).toEqual({
      postgres: 5432,
      mysql: 3306,
      mariadb: 3306,
      sqlserver: 1433,
      oracle: 2484,
      mongodb: 27017,
      opensearch: 9200,
    });
    expect(isCopySourceEngine("mongodb")).toBe(true);
    expect(isCopySourceEngine("opensearch")).toBe(true);
    expect(isCopySourceEngine("postgres")).toBe(false);
    expect(isCopySourceEngine(undefined)).toBe(false);
    expect(isCopySourceEngine(null)).toBe(false);
    expect(isDeprecatedSourceEngine("mongodb")).toBe(true);
    expect(isDeprecatedSourceEngine("opensearch")).toBe(true);
    for (const engine of [
      "postgres",
      "mysql",
      "mariadb",
      "sqlserver",
      "oracle",
    ] as const) {
      expect(isDeprecatedSourceEngine(engine)).toBe(false);
    }
    expect(isDeprecatedSourceEngine(undefined)).toBe(false);
    expect(isDeprecatedSourceEngine(null)).toBe(false);
  });
});
