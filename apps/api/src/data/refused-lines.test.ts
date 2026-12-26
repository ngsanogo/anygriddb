import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RefusedLine } from "./import-report.js";
import { RefusedLines } from "./refused-lines.js";

const refused = (line: number): RefusedLine => ({
  line,
  cells: [`k${String(line)}`, 'a "word"\n'],
  refusals: [
    {
      column: "Qty",
      value: "never written twice",
      message: "Refused",
      code: "value_duplicate",
      detail: "Qty",
    },
  ],
});
const kept = (line: number) => ({
  line,
  cells: [`k${String(line)}`, 'a "word"\n'],
  refusals: [{ column: "Qty", code: "value_duplicate", detail: "Qty" }],
});

describe("the refused lines an import keeps", () => {
  let folder = "";
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "refused-lines-"));
  });
  afterAll(async () => {
    await rm(folder, { recursive: true, force: true });
  });
  const written = async (path: string): Promise<unknown> =>
    JSON.parse(await readFile(path, "utf8"));

  it("are one document, however many batches they came in", async () => {
    const path = join(folder, "two");
    const file = new RefusedLines(path, ["Code", "Qty"]);
    await file.add([refused(2), refused(5)]);
    await file.add([]);
    await file.add([refused(9)]);
    expect(await file.end()).toBe(3);
    expect(await written(path)).toEqual({
      headers: ["Code", "Qty"],
      lines: [kept(2), kept(5), kept(9)],
    });
  });

  it("stop at 10,000, and the document still ends", async () => {
    const path = join(folder, "many");
    const file = new RefusedLines(path, ["Code", "Qty"]);
    const lines = Array.from({ length: 6_000 }, (_, index) => refused(index));
    await file.add(lines);
    await file.add(lines);
    await file.add(lines);
    expect(await file.end()).toBe(10_000);
    expect((await written(path)) as { lines: unknown[] }).toHaveProperty(
      "lines.length",
      10_000,
    );
  });

  it("make no file when there is none", async () => {
    const path = join(folder, "none");
    const file = new RefusedLines(path, ["Code"]);
    await file.add([]);
    expect(await file.end()).toBe(0);
    await expect(stat(path)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
