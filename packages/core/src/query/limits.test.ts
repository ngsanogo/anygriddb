import { describe, expect, it } from "vitest";
import type { DialectName } from "./dialect";
import {
  formulaLimits,
  limitKey,
  limitOf,
  precisionLimit,
  regexLimit,
} from "./limits";

const CLIENTS: DialectName[] = ["mysql", "mariadb", "sqlserver", "oracle"];

describe("what an engine computes otherwise", () => {
  it("says each function computed in floating point, on every engine but PostgreSQL", () => {
    for (const fn of [
      "sqrt",
      "exp",
      "ln",
      "log",
      "power",
      "std_dev",
      "variance",
      "std_dev_pop",
      "variance_pop",
    ]) {
      expect(limitOf("postgres", fn), fn).toBeNull();
      for (const engine of CLIENTS) {
        expect(limitOf(engine, fn), `${engine} ${fn}`).toEqual({
          code: "approximate",
          engine,
          fn: fn.toUpperCase(),
        });
      }
    }
    for (const engine of CLIENTS) {
      expect(limitOf(engine, "abs"), engine).toBeNull();
      expect(limitOf(engine, "round"), engine).toBeNull();
    }
  });

  it("says a JSON number read as a float on MySQL alone", () => {
    expect(limitOf("mysql", "json_extract")).toEqual({
      code: "approximate",
      engine: "mysql",
      fn: "JSON_EXTRACT",
    });
    for (const engine of [
      "postgres",
      "mariadb",
      "sqlserver",
      "oracle",
    ] as const) {
      expect(limitOf(engine, "json_extract"), engine).toBeNull();
    }
  });

  it("says a pattern's match may differ on MySQL and MariaDB alone", () => {
    for (const engine of ["mysql", "mariadb"] as const) {
      expect(regexLimit(engine, "regex_extract")).toEqual({
        code: "regex",
        engine,
        fn: "REGEX_EXTRACT",
      });
    }
    for (const engine of ["postgres", "sqlserver", "oracle"] as const) {
      expect(regexLimit(engine, "regex_extract"), engine).toBeNull();
    }
  });

  it("keys a limit by its engine, its kind and its function, once each", () => {
    expect(limitKey(precisionLimit("oracle"))).toBe("oracle:precision:");
    expect(limitKey({ code: "approximate", engine: "mysql", fn: "SQRT" })).toBe(
      "mysql:approximate:SQRT",
    );
  });

  it("marks a function where it is written, and a field of the same name nowhere", () => {
    expect(formulaLimits("LN({sqrt}) + {power}", "oracle")).toEqual([
      { code: "approximate", engine: "oracle", fn: "LN", from: 0, to: 2 },
    ]);
  });
});
