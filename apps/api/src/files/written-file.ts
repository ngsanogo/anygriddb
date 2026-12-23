import { AppError } from "@tableurdb/core";
import { once } from "node:events";
import { createWriteStream, type WriteStream } from "node:fs";
import { finished } from "node:stream/promises";
import { outOfRoom } from "./disk.js";

/** A file written piece by piece, which a failure of its own fails. */
export type WrittenFile = {
  /** For a writer that takes a stream (a workbook's). */
  readonly stream: WriteStream;
  /** Writes `text`, and waits while the disk is behind. */
  write(text: string): Promise<void>;
  /** What `work` gives, or the file's failure as soon as it has one. */
  within<T>(work: Promise<T>): Promise<T>;
  /** Ends the file, once all of it is written. */
  end(): Promise<void>;
  /** Stops writing; whoever made the file removes it. */
  destroy(): void;
};

/**
 * Opens a new file at `path`, for this process alone. A stream's failure
 * (a disk full, its folder gone) that nothing listens for is thrown where
 * nothing catches it, and stops the process with everyone's requests and
 * jobs: here it fails what writes the file, at its next step or the one it
 * waits on. A disk with no room left is said as such.
 */
export function openWrittenFile(path: string): WrittenFile {
  const stream = createWriteStream(path, { flags: "wx", mode: 0o600 });
  let fail: (error: unknown) => void = () => undefined;
  const failed = new Promise<never>((_resolve, reject) => {
    fail = reject;
  });
  // Said to whoever writes next. A file nobody writes again has no one to
  // tell, and is not a failure of the process.
  failed.catch(() => undefined);
  stream.on("error", (error) => {
    fail(
      outOfRoom(error)
        ? new AppError("instance_storage_full", { cause: error })
        : error,
    );
  });
  const within = <T>(work: Promise<T>): Promise<T> =>
    Promise.race([work, failed]);
  return {
    stream,
    within,
    async write(text) {
      if (!stream.write(text)) await within(once(stream, "drain"));
    },
    async end() {
      stream.end();
      await within(finished(stream));
    },
    destroy() {
      stream.destroy();
    },
  };
}
