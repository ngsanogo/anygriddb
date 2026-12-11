import { describe, expect, it } from "vitest";
import {
  UNKNOWN_DIGITS,
  columnDigits,
  exactDividend,
  literalDigits,
  mayOverflow,
  productDigits,
  quotientDigits,
  sumDigits,
  unionDigits,
  type Digits,
} from "./digits";

const d = (p: number, s: number): Digits => ({ p, s });

describe("a SQL Server column's digits", () => {
  it.each([
    ["decimal(14,2)", d(14, 2)],
    [" NUMERIC(10,  3) ", d(10, 3)],
    ["decimal(38,10)", d(38, 10)],
    ["tinyint", d(3, 0)],
    ["smallint", d(5, 0)],
    ["int", d(10, 0)],
    ["bigint", d(19, 0)],
    ["money", d(19, 4)],
    ["smallmoney", d(10, 4)],
    // Read as decimal(38,10).
    ["float", d(38, 10)],
    ["float(24)", d(38, 10)],
    ["real", d(38, 10)],
    // What it cannot tell is as wide as can be: never taken as exact.
    ["decimal(14,2) sparse", UNKNOWN_DIGITS],
    ["xdecimal(14,2)", UNKNOWN_DIGITS],
    ["varchar(10)", UNKNOWN_DIGITS],
  ])("reads %j as %j", (type, digits) => {
    expect(columnDigits(type)).toEqual(digits);
  });
});

describe("a literal's digits", () => {
  it.each([
    ["123.45", d(5, 2)],
    ["-123.45", d(5, 2)],
    ["100", d(3, 0)],
    ["007", d(1, 0)],
    ["0", d(1, 0)],
    ["-0.5", d(1, 1)],
    ["0.000", d(3, 3)],
    [`1.${"5".repeat(40)}`, d(38, 38)],
  ])("reads %j as %j", (value, digits) => {
    expect(literalDigits(value)).toEqual(digits);
  });
});

describe("T-SQL's type of a result", () => {
  it("adds with the larger scale and one more whole digit", () => {
    expect(sumDigits(d(14, 2), d(10, 5))).toEqual({
      digits: d(18, 5),
      exact: true,
    });
    expect(sumDigits(d(37, 0), d(1, 0))).toEqual({
      digits: d(38, 0),
      exact: true,
    });
    expect(sumDigits(d(38, 0), d(38, 2))).toMatchObject({
      digits: { p: 38 },
      exact: false,
    });
  });

  it("multiplies to p1 + p2 + 1 digits, s1 + s2 of them decimals", () => {
    expect(productDigits(d(10, 2), d(5, 3))).toEqual({
      digits: d(16, 5),
      exact: true,
    });
    expect(productDigits(d(20, 10), d(10, 5))).toEqual({
      digits: d(31, 15),
      exact: true,
    });
    // 38 digits still fit.
    expect(productDigits(d(20, 10), d(17, 7))).toEqual({
      digits: d(38, 17),
      exact: true,
    });
  });

  it("past 38 digits, keeps a whole part under 32, or 6 decimals", () => {
    // 26 whole digits: the scale shrinks to the 12 left.
    expect(productDigits(d(25, 10), d(20, 10))).toEqual({
      digits: d(38, 12),
      exact: false,
    });
    // 31 whole digits: 7 left.
    expect(productDigits(d(20, 10), d(30, 10))).toEqual({
      digits: d(38, 7),
      exact: false,
    });
    // 57 whole digits: 6 decimals, or fewer if there were fewer.
    expect(productDigits(d(38, 10), d(38, 10))).toEqual({
      digits: d(38, 6),
      exact: false,
    });
    expect(productDigits(d(38, 2), d(38, 2))).toEqual({
      digits: d(38, 4),
      exact: false,
    });
  });

  it("divides to max(6, s1 + p2 + 1) decimals", () => {
    expect(quotientDigits(d(10, 2), d(5, 3))).toEqual({
      digits: d(19, 8),
      exact: true,
    });
    expect(quotientDigits(d(10, 0), d(1, 0))).toEqual({
      digits: d(16, 6),
      exact: true,
    });
    expect(quotientDigits(d(38, 10), d(10, 2))).toEqual({
      digits: d(38, 8),
      exact: false,
    });
  });

  it("gives a CASE the larger scale and the larger whole part", () => {
    expect(unionDigits([d(14, 2), d(10, 5)])).toEqual({
      digits: d(17, 5),
      exact: true,
    });
    expect(unionDigits([])).toEqual({ digits: d(1, 0), exact: true });
    expect(unionDigits([d(38, 0), d(10, 0)])).toEqual({
      digits: d(38, 0),
      exact: true,
    });
    expect(unionDigits([d(38, 30), d(20, 0)])).toEqual({
      digits: d(38, 18),
      exact: false,
    });
    expect(unionDigits([d(38, 0), d(38, 38)])).toEqual({
      digits: d(38, 0),
      exact: false,
    });
  });
});

describe("where T-SQL's limit truly applies", () => {
  it("may overflow past 32 whole digits", () => {
    expect(mayOverflow(d(20, 0), d(12, 0), "mul")).toBe(true);
    expect(mayOverflow(d(20, 0), d(11, 0), "mul")).toBe(false);
    expect(mayOverflow(d(30, 0), d(10, 3), "div")).toBe(true);
    expect(mayOverflow(d(30, 0), d(10, 2), "div")).toBe(false);
  });

  it("widens a dividend to 20 decimals while the quotient keeps 21", () => {
    expect(exactDividend(d(10, 2), d(5, 0))).toEqual(d(28, 20));
    expect(exactDividend(d(30, 25), d(1, 0))).toEqual(d(30, 25));
    expect(exactDividend(d(10, 0), d(10, 7))).toEqual(d(30, 20));
    expect(exactDividend(d(10, 0), d(10, 8))).toBeNull();
    expect(exactDividend(d(17, 0), d(1, 0))).toEqual(d(37, 20));
    expect(exactDividend(d(18, 0), d(1, 0))).toBeNull();
  });
});
