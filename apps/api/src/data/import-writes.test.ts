import { AppError } from "@tableurdb/core";
import { describe, expect, it } from "vitest";
import { halves, writeKeepingRest } from "./import-writes.js";

type Line = { line: number };

/**
 * A batch of `count` lines whose `refused` lines a write refuses, and what
 * the writes did: how many, how many rows each wrote, which lines were kept
 * in the order written, and which were reported refused.
 */
async function writeBatch(count: number, refused: (line: number) => boolean) {
  const lines: Line[] = Array.from({ length: count }, (_, at) => ({
    line: at + 2,
  }));
  const done = {
    writes: 0,
    rows: 0,
    kept: [] as number[],
    named: [] as number[],
  };
  const ids = await writeKeepingRest(
    lines,
    halves,
    (part) => {
      done.writes += 1;
      done.rows += part.length;
      if (part.some((item) => refused(item.line))) {
        return Promise.reject(new AppError("value_duplicate"));
      }
      done.kept.push(...part.map((item) => item.line));
      return Promise.resolve(part.map((item) => `row-${item.line}`));
    },
    { refuseWrite: (line) => done.named.push(line) },
  );
  return { ...done, ids };
}

describe("writeKeepingRest", () => {
  it("finds one refused line of a thousand in some twenty writes", async () => {
    const done = await writeBatch(1000, (line) => line === 437);
    expect(done.named).toEqual([437]);
    expect(done.writes).toBeLessThanOrEqual(21);
    expect(done.ids.filter((id) => id === undefined)).toHaveLength(1);
  });

  it("writes a batch refused whole about once a row, not twice", async () => {
    const done = await writeBatch(1000, () => true);
    expect(done.named).toHaveLength(1000);
    expect(done.kept).toEqual([]);
    // Halving to the end tries 1,999 parts and every row ten times.
    expect(done.writes).toBeLessThanOrEqual(1030);
    expect(done.rows).toBeLessThanOrEqual(4100);
  });

  it("keeps the lines' order, whatever runs of refusals it meets", async () => {
    const refused = (line: number) =>
      line % 3 === 0 || (line >= 100 && line < 300);
    const done = await writeBatch(1000, refused);
    const lines = Array.from({ length: 1000 }, (_, at) => at + 2);
    expect(done.kept).toEqual(lines.filter((line) => !refused(line)));
    expect(done.named).toEqual(lines.filter(refused));
    expect(done.ids).toEqual(
      lines.map((line) => (refused(line) ? undefined : `row-${line}`)),
    );
  });

  it("stops at a refusal that is not a row's", async () => {
    await expect(
      writeKeepingRest(
        [{ line: 2 }, { line: 3 }],
        halves,
        () => Promise.reject(new AppError("internal_error")),
        { refuseWrite: () => undefined },
      ),
    ).rejects.toMatchObject({ code: "internal_error" });
  });
});
