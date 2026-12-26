/**
 * The lines an import refused, kept as the file of its job for whoever made
 * it (`GET /api/jobs/:id/file`): the file's own columns, those lines, and
 * why each was refused as a code, which the app puts in its reader's words
 * when it makes a file to correct of them.
 */
import { type FileHandle, open } from "node:fs/promises";
import { ceilingOf } from "@tableurdb/core";
import type { RefusedLine } from "./import-report.js";

const MAX_LINES = ceilingOf("import.refused_kept");

export class RefusedLines {
  private file: FileHandle | undefined;
  /** Lines kept: the rest of a file refused whole is left out. */
  private kept = 0;

  constructor(
    private readonly path: string,
    private readonly headers: readonly string[],
  ) {}

  /** Writes them as they come: a file refused whole is not held in memory. */
  async add(lines: readonly RefusedLine[]): Promise<void> {
    const taken = lines.slice(0, MAX_LINES - this.kept);
    if (taken.length === 0) return;
    this.file ??= await this.begin();
    const separator = this.kept === 0 ? "" : ",";
    this.kept += taken.length;
    await this.file.writeFile(
      separator +
        taken
          .map(({ line, cells, refusals }) =>
            JSON.stringify({
              line,
              cells,
              refusals: refusals.map(({ column, code, detail }) => ({
                column,
                code,
                detail,
              })),
            }),
          )
          .join(","),
    );
  }

  /** Ends the file; how many lines it holds, 0 when there is none. */
  async end(): Promise<number> {
    await this.file?.writeFile("]}");
    await this.close();
    return this.kept;
  }

  async close(): Promise<void> {
    await this.file?.close();
    this.file = undefined;
  }

  private async begin(): Promise<FileHandle> {
    const file = await open(this.path, "wx", 0o600);
    await file.writeFile(
      `{"headers":${JSON.stringify(this.headers)},"lines":[`,
    );
    return file;
  }
}
