/**
 * The process one import file is read in (ADR 0203). It holds nothing of
 * the instance: no environment, no connection, no file but its own code,
 * the one it reads and a folder for what it parks on the disk. A hostile
 * file can exhaust its heap or its time, never the API process. Reading
 * rows, it sends a batch, then waits to be asked for the next (ADR 0064).
 */
import { AppError } from "@anygriddb/core";
import {
  isFileRefusal,
  readImportFile,
  scanImportFile,
  scanWorkbook,
} from "./import-file.js";
import type { ReaderReply, ReaderTask } from "./import-isolated.js";

function post(reply: ReaderReply): void {
  process.send?.(reply);
}

function refusal(error: unknown): ReaderReply {
  return error instanceof AppError && isFileRefusal(error.code)
    ? { kind: "error", code: error.code, detail: error.detail }
    : { kind: "error", code: "invalid_import" };
}

/** What the API process says next: the task first, then each "next". */
function told(): Promise<unknown> {
  return new Promise((resolve) => {
    process.once("message", resolve);
  });
}

async function run(task: ReaderTask): Promise<void> {
  if (task.mode === "workbook") {
    post({
      kind: "workbook",
      sheets: await scanWorkbook(
        task.path,
        task.maxRows,
        task.blank,
        task.inflated,
      ),
    });
    return;
  }
  if (task.mode === "scan") {
    const { shape, preview } = await scanImportFile(
      task.format,
      task.path,
      task.maxRows,
      task.blank,
      task.inflated,
      task.choice,
    );
    post({ kind: "scan", shape, preview });
    return;
  }
  for await (const rows of readImportFile(
    task.shape,
    task.path,
    task.size,
    task.maxRows,
    task.inflated,
  )) {
    post({ kind: "batch", rows });
    await told();
  }
  post({ kind: "done" });
}

// The API process ends this one once it has its answer; when it is gone
// itself, nobody waits for one. Listening also keeps this process there
// until its last answer is read.
process.once("disconnect", () => {
  process.exit();
});
const first = told();
post({ kind: "ready" });
try {
  await run((await first) as ReaderTask);
} catch (error) {
  post(refusal(error));
}
