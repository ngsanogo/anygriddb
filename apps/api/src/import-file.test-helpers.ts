import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { type ImportFormat, madeNames } from "@tableurdb/core";
import {
  type ImportPreview,
  type ReadChoice,
  readImportFile,
  scanImportFile,
  type SheetRow,
  type SheetShape,
} from "./import-file.js";

/** Writes `bytes` to a file of its own and runs `use` on its path. */
export async function onDisk<T>(
  bytes: Buffer | string,
  use: (path: string) => Promise<T>,
): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "tableurdb-import-test-"));
  try {
    const path = join(folder, "file");
    await writeFile(path, bytes);
    return await use(path);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Both passes over a file, in this thread: what an import reads of it. */
export function readImport(
  format: ImportFormat,
  bytes: Buffer | string,
  options: { maxRows?: number; batch?: number; choice?: ReadChoice } = {},
): Promise<{ shape: SheetShape; preview: ImportPreview; rows: SheetRow[] }> {
  const maxRows = options.maxRows ?? 1_000_000;
  return onDisk(bytes, async (path) => {
    const { shape, preview } = await scanImportFile(
      format,
      path,
      maxRows,
      madeNames(),
      undefined,
      options.choice,
    );
    const rows: SheetRow[] = [];
    for await (const batch of readImportFile(
      shape,
      path,
      options.batch ?? 2,
      maxRows,
    )) {
      rows.push(...batch);
    }
    return { shape, preview, rows };
  });
}

/**
 * An archive of `parts`, in their order. `beyond` names one whose header
 * says its data goes on past the end of the file.
 */
export function archiveOf(
  parts: ReadonlyArray<readonly [name: string, text: string]>,
  beyond?: string,
): Buffer {
  const files: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [path, text] of parts) {
    const name = Buffer.from(path);
    const data = deflateRawSync(text);
    // From the version needed to the lengths, both headers say the same.
    const about = Buffer.alloc(26);
    about.writeUInt16LE(20, 0);
    about.writeUInt16LE(8, 4);
    about.writeUInt32LE(crc32(text), 10);
    about.writeUInt32LE(data.length, 14);
    about.writeUInt32LE(Buffer.byteLength(text), 18);
    about.writeUInt16LE(name.length, 22);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    about.copy(entry, 6);
    entry.writeUInt32LE(offset, 42);
    directory.push(entry, name);
    const local = Buffer.alloc(4);
    local.writeUInt32LE(0x04034b50, 0);
    if (path === beyond) about.writeUInt32LE(0x7fffffff, 14);
    files.push(local, about, name, data);
    offset += 30 + name.length + data.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, ...directory, end]);
}

/** The cells of the rows read, without their lines. */
export function cellsOf(rows: readonly SheetRow[]): string[][] {
  return rows.map((row) => row.cells);
}
