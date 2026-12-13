import { describe, expect, it } from "vitest";
import {
  copiedLine,
  failureChain,
  failureName,
  lineContext,
  type LogLine,
} from "./log-line";

const LINE: LogLine = {
  seq: 1,
  time: "2026-12-13T18:00:00.000Z",
  level: "error",
  message: "trpc failed",
  code: "internal_error",
  procedure: "rows.list",
  request: {
    method: "GET",
    url: "/trpc/rows.list?…",
    remoteAddress: "203.0.113.8",
  },
  error: {
    type: "RowsUnreadable",
    stack: "    at read (rows.ts:1:1)",
    cause: {
      type: "DatabaseError",
      code: "23505",
      constraint: "rows_pkey",
      stack: "    at query (pg.js:2:2)",
    },
  },
};
const WORDS = { time: "13 Dec 2026", level: "Error" };

describe("a line of the process log", () => {
  it("is copied with the failure and its causes", () => {
    expect(copiedLine(LINE, WORDS).split("\n")).toEqual([
      "13 Dec 2026",
      "Error",
      "trpc failed",
      "rows.list internal_error",
      "GET /trpc/rows.list?…",
      "203.0.113.8",
      "RowsUnreadable",
      "    at read (rows.ts:1:1)",
      "DatabaseError 23505 rows_pkey",
      "    at query (pg.js:2:2)",
    ]);
  });

  it("is copied without blanks for what it does not have", () => {
    const bare: LogLine = {
      seq: 2,
      time: LINE.time,
      level: "info",
      message: "shutting down",
    };
    expect(copiedLine(bare, WORDS)).toBe("13 Dec 2026\nError\nshutting down");
    expect(failureChain(bare)).toEqual([]);
    expect(lineContext(bare)).toBe("");
    expect(lineContext({ ...bare, task: "purge" })).toBe("purge");
  });

  it("names a failure by what is known of it", () => {
    expect(failureChain(LINE).map(failureName)).toEqual([
      "RowsUnreadable",
      "DatabaseError 23505 rows_pkey",
    ]);
  });
});
