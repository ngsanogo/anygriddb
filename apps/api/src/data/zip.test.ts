import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isZip, ZipError, ZipReader, ZipWriter } from "./zip.js";

describe("ZIP archives", () => {
  let folder = "";
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "anygriddb-zip-"));
  });
  afterAll(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  async function archive(name: string) {
    const path = join(folder, name);
    const writer = new ZipWriter(path);
    const document = Buffer.from(JSON.stringify({ hello: "é".repeat(5000) }));
    const file = randomBytes(300_000);
    await writer.addBuffer("snapshot.json", document);
    const seen: Buffer[] = [];
    const size = await writer.addStream(
      "files/attA",
      Readable.from([file.subarray(0, 1000), file.subarray(1000)]),
      (chunk) => seen.push(chunk),
    );
    await writer.addStream("files/empty", Readable.from([]));
    const total = await writer.finish();
    return { path, document, file, size, total, seen };
  }

  it("reads back what it wrote, deflated or stored", async () => {
    const made = await archive("round.zip");
    expect(made.size).toBe(made.file.length);
    expect(Buffer.concat(made.seen).equals(made.file)).toBe(true);
    const bytes = await readFile(made.path);
    expect(bytes.length).toBe(made.total);
    expect(isZip(bytes)).toBe(true);
    expect(isZip(Buffer.from("{}"))).toBe(false);

    const reader = await ZipReader.open(made.path, { maxEntries: 10 });
    expect([...reader.entries.keys()]).toEqual([
      "snapshot.json",
      "files/attA",
      "files/empty",
    ]);
    expect(reader.entries.get("snapshot.json")?.compressed).toBeLessThan(
      made.document.length,
    );
    expect(
      (await reader.read("snapshot.json", 1e6))?.equals(made.document),
    ).toBe(true);
    expect((await reader.read("files/attA", 1e6))?.equals(made.file)).toBe(
      true,
    );
    expect((await reader.read("files/empty", 10))?.length).toBe(0);
    expect(await reader.read("files/none", 10)).toBeUndefined();
  });

  it("raises nothing when given up with writes still pending", async () => {
    const seen: unknown[] = [];
    const onUncaught = (error: unknown) => seen.push(error);
    process.on("uncaughtException", onUncaught);
    try {
      const writer = new ZipWriter(join(folder, "given-up.zip"));
      const pending = writer.addBuffer("a.bin", randomBytes(4_000_000));
      writer.abort();
      await pending.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(seen).toEqual([]);
    } finally {
      process.off("uncaughtException", onUncaught);
    }
  });

  it("refuses an entry over the limit, a changed byte, and a duplicate name", async () => {
    const made = await archive("broken.zip");
    const reader = await ZipReader.open(made.path, { maxEntries: 10 });
    await expect(reader.read("files/attA", 1000)).rejects.toThrow(ZipError);
    await expect(ZipReader.open(made.path, { maxEntries: 2 })).rejects.toThrow(
      "Too many entries",
    );

    const bytes = await readFile(made.path);
    const entry = reader.entries.get("files/attA");
    if (!entry) throw new Error("no entry");
    // A byte inside the stored file: its CRC no longer matches.
    const corrupt = Buffer.from(bytes);
    const at = entry.offset + 30 + "files/attA".length + 10;
    corrupt[at] = (corrupt[at] ?? 0) ^ 0xff;
    const path = join(folder, "corrupt.zip");
    await writeFile(path, corrupt);
    const damaged = await ZipReader.open(path, { maxEntries: 10 });
    await expect(damaged.read("files/attA", 1e6)).rejects.toThrow(
      "Broken entry",
    );

    const twice = new ZipWriter(join(folder, "twice.zip"));
    await twice.addBuffer("a", Buffer.from("1"));
    await expect(twice.addBuffer("a", Buffer.from("2"))).rejects.toThrow(
      "Duplicate entry",
    );
    twice.abort();
    await writeFile(join(folder, "plain.json"), "{}");
    await expect(
      ZipReader.open(join(folder, "plain.json"), { maxEntries: 10 }),
    ).rejects.toThrow("Not a ZIP archive");
  });

  /** Lines written one at a time, as a snapshot writes a table's rows. */
  async function* rows(count: number): AsyncGenerator<string> {
    for (let index = 1; index <= count; index += 1) {
      yield `${JSON.stringify({ __seq: String(index), name: `é${String(index)}` })}\n`;
    }
  }

  async function collect(lines: AsyncIterable<string>): Promise<string[]> {
    const out: string[] = [];
    for await (const line of lines) out.push(line);
    return out;
  }

  // Several deflate blocks, and lines across them: on a loaded runner the
  // writing and reading of 20,000 lines once passed five seconds.
  it(
    "writes lines deflated as they come and reads them back one at a time",
    { timeout: 30_000 },
    async () => {
      const path = join(folder, "lines.zip");
      const writer = new ZipWriter(path);
      const size = await writer.addDeflatedStream("rows/t.ndjson", rows(5_000));
      await writer.addDeflatedStream("rows/empty.ndjson", rows(0));
      await writer.finish();
      const reader = await ZipReader.open(path, { maxEntries: 10 });
      const entry = reader.entries.get("rows/t.ndjson");
      expect(entry?.size).toBe(size);
      expect(entry?.compressed).toBeLessThan(size / 2);
      const lines = await collect(
        reader.lines("rows/t.ndjson", { maxLine: 1000 }),
      );
      expect(lines).toHaveLength(5_000);
      expect(JSON.parse(lines[4_999] ?? "{}")).toEqual({
        __seq: "5000",
        name: "é5000",
      });
      expect(
        await collect(reader.lines("rows/empty.ndjson", { maxLine: 10 })),
      ).toEqual([]);
      await expect(reader.check("rows/t.ndjson")).resolves.toBeUndefined();
    },
  );

  it("reads a line that comes in many pieces, as long as a line may be", async () => {
    const path = join(folder, "long-line.zip");
    const writer = new ZipWriter(path);
    // Letters of two bytes, so that some pieces end inside one.
    const long = "é".repeat(1_500_000);
    async function* three() {
      yield `first\n${long}`;
      yield "\nlast";
    }
    await writer.addDeflatedStream("rows/t.ndjson", three());
    await writer.finish();
    const reader = await ZipReader.open(path, { maxEntries: 10 });
    const lines = await collect(
      reader.lines("rows/t.ndjson", { maxLine: 3_000_000 }),
    );
    expect(lines.map((line) => line.length)).toEqual([5, long.length, 4]);
    expect(lines[1] === long).toBe(true);
    expect([lines[0], lines[2]]).toEqual(["first", "last"]);
    await expect(
      collect(reader.lines("rows/t.ndjson", { maxLine: 2_999_999 })),
    ).rejects.toThrow("Line too long");
  });

  it("reads a last line without its newline, and refuses an empty line wherever it is", async () => {
    const path = join(folder, "lines-empty.zip");
    const writer = new ZipWriter(path);
    const texts: Record<string, string> = {
      "ended.ndjson": "a\nb\n",
      "open.ndjson": "a\nb",
      "between.ndjson": "a\n\nb\n",
      "first.ndjson": "\na\n",
      "last.ndjson": "a\n\n",
      // What deflate packs a thousand times over, and gives no line.
      "run.ndjson": "\n".repeat(1_000_000),
    };
    for (const [name, text] of Object.entries(texts)) {
      await writer.addDeflatedStream(name, Readable.from([text]));
    }
    expect(writer.inflated).toBe(
      Object.values(texts).reduce((sum, text) => sum + text.length, 0),
    );
    await writer.finish();
    const reader = await ZipReader.open(path, { maxEntries: 10 });
    const read = (name: string) =>
      collect(reader.lines(name, { maxLine: 1000 }));
    expect(await read("ended.ndjson")).toEqual(["a", "b"]);
    expect(await read("open.ndjson")).toEqual(["a", "b"]);
    for (const name of [
      "between.ndjson",
      "first.ndjson",
      "last.ndjson",
      "run.ndjson",
    ]) {
      await expect(read(name)).rejects.toThrow("Empty line");
    }
  });

  it("refuses a missing entry, a line too long, and a changed byte in a deflated entry", async () => {
    const path = join(folder, "lines-broken.zip");
    const writer = new ZipWriter(path);
    await writer.addDeflatedStream("rows/t.ndjson", rows(5_000));
    await writer.finish();
    const reader = await ZipReader.open(path, { maxEntries: 10 });
    await expect(
      collect(reader.lines("rows/none.ndjson", { maxLine: 1000 })),
    ).rejects.toThrow("Missing entry");
    await expect(
      collect(reader.lines("rows/t.ndjson", { maxLine: 10 })),
    ).rejects.toThrow("Line too long");

    const entry = reader.entries.get("rows/t.ndjson");
    if (!entry) throw new Error("no entry");
    const bytes = await readFile(path);
    const corrupt = Buffer.from(bytes);
    const at =
      entry.offset +
      30 +
      "rows/t.ndjson".length +
      Math.floor(entry.compressed / 2);
    corrupt[at] = (corrupt[at] ?? 0) ^ 0xff;
    const damagedPath = join(folder, "lines-corrupt.zip");
    await writeFile(damagedPath, corrupt);
    const damaged = await ZipReader.open(damagedPath, { maxEntries: 10 });
    await expect(
      collect(damaged.lines("rows/t.ndjson", { maxLine: 1e6 })),
    ).rejects.toThrow(ZipError);
    await expect(damaged.check("rows/t.ndjson")).rejects.toThrow(ZipError);
  });

  /**
   * A copy of the archive at `path` whose central record for `name` says
   * otherwise: a crafted file, as anyone may send one.
   */
  async function lying(
    path: string,
    name: string,
    says: { size?: number; compressed?: number; crc?: number },
    as: string,
  ): Promise<string> {
    const bytes = Buffer.from(await readFile(path));
    const central = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
    for (let at = bytes.indexOf(central); at >= 0;) {
      const length = bytes.readUInt16LE(at + 28);
      if (bytes.toString("utf8", at + 46, at + 46 + length) === name) {
        if (says.crc !== undefined) bytes.writeUInt32LE(says.crc, at + 16);
        if (says.compressed !== undefined) {
          bytes.writeUInt32LE(says.compressed, at + 20);
        }
        if (says.size !== undefined) bytes.writeUInt32LE(says.size, at + 24);
        const out = join(folder, as);
        await writeFile(out, bytes);
        return out;
      }
      at = bytes.indexOf(central, at + 4);
    }
    throw new Error(`no entry ${name}`);
  }

  it("reads no further than an entry says it holds, and refuses one whose sum or size lies", async () => {
    const path = join(folder, "bomb.zip");
    const writer = new ZipWriter(path);
    // Some kilobytes once deflated, and past every bound below: each line
    // is read one by one, which a busy machine takes its time over.
    await writer.addBuffer("rows/t.ndjson", Buffer.from("a\n".repeat(400_000)));
    const noise = randomBytes(2_000);
    await writer.addBuffer("files/noise", noise);
    await writer.finish();

    // Said to hold 100 bytes: reading stops past them, not at the end.
    const small = await lying(
      path,
      "rows/t.ndjson",
      { size: 100 },
      "small.zip",
    );
    const bomb = await ZipReader.open(small, { maxEntries: 10 });
    let seen = 0;
    await expect(
      bomb.check("rows/t.ndjson", (chunk) => {
        seen += chunk.length;
      }),
    ).rejects.toThrow("Broken entry");
    expect(seen).toBeLessThan(200_000);
    let lines = 0;
    await expect(
      (async () => {
        for await (const line of bomb.lines("rows/t.ndjson", {
          maxLine: 1000,
        })) {
          if (line === "a") lines += 1;
        }
      })(),
    ).rejects.toThrow("Broken entry");
    expect(lines).toBeLessThan(100_000);
    await expect(bomb.read("rows/t.ndjson", 1e6)).rejects.toThrow(
      "Broken entry",
    );

    // Its sum changed, every byte as written: refused by each reader.
    const summed = await lying(path, "rows/t.ndjson", { crc: 1 }, "sum.zip");
    const wrong = await ZipReader.open(summed, { maxEntries: 10 });
    await expect(wrong.read("rows/t.ndjson", 1e7)).rejects.toThrow(
      "Broken entry",
    );
    await expect(wrong.check("rows/t.ndjson")).rejects.toThrow("Broken entry");
    // Every line read as written, the entry refused at its end: counted,
    // since an assertion a line costs seconds over so many of them.
    let other = 0;
    await expect(
      (async () => {
        for await (const line of wrong.lines("rows/t.ndjson", {
          maxLine: 1000,
        })) {
          if (line !== "a") other += 1;
        }
      })(),
    ).rejects.toThrow("Broken entry");
    expect(other).toBe(0);

    // Small by what it says it holds, large by what it stores: refused
    // before it is read.
    const stored = await ZipReader.open(path, { maxEntries: 10 });
    expect(stored.entries.get("files/noise")?.compressed).toBeGreaterThan(
      1_000,
    );
    const light = await lying(path, "files/noise", { size: 10 }, "light.zip");
    await expect(
      (await ZipReader.open(light, { maxEntries: 10 })).read(
        "files/noise",
        1_000,
      ),
    ).rejects.toThrow("Entry too large");
    expect((await stored.read("files/noise", 1e6))?.equals(noise)).toBe(true);
  });

  it("refuses an archive whose directory, entry, or entry's header lies where it is", async () => {
    const made = await archive("placed.zip");
    const bytes = await readFile(made.path);
    const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    const broken = async (as: string, edit: (copy: Buffer) => void) => {
      const copy = Buffer.from(bytes);
      edit(copy);
      const out = join(folder, as);
      await writeFile(out, copy);
      return out;
    };
    // The directory said to start past the file's end.
    const directory = await broken("directory.zip", (copy) => {
      copy.writeUInt32LE(bytes.length, end + 16);
    });
    await expect(ZipReader.open(directory, { maxEntries: 10 })).rejects.toThrow(
      "Broken archive",
    );
    // An entry said to lie past it.
    const entry = await lying(
      made.path,
      "files/attA",
      { compressed: bytes.length },
      "entry.zip",
    );
    await expect(ZipReader.open(entry, { maxEntries: 10 })).rejects.toThrow(
      "Broken archive",
    );
    // An entry whose local header is not one.
    const found = (
      await ZipReader.open(made.path, { maxEntries: 10 })
    ).entries.get("snapshot.json");
    const header = await broken("header.zip", (copy) => {
      copy.writeUInt32LE(0, found?.offset ?? 0);
    });
    await expect(
      (await ZipReader.open(header, { maxEntries: 10 })).read(
        "snapshot.json",
        1e6,
      ),
    ).rejects.toThrow("Broken archive");
  });
});
