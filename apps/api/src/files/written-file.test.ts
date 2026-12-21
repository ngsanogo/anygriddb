import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openWrittenFile } from "./written-file.js";

describe("a file written piece by piece", () => {
  let folder = "";

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "written-file-"));
  });
  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it("holds every piece once ended", async () => {
    const path = join(folder, "out.txt");
    const file = openWrittenFile(path);
    await file.write("a,b\n");
    await file.write("x".repeat(256 * 1024));
    await file.end();
    const text = await readFile(path, "utf8");
    expect(text.startsWith("a,b\n")).toBe(true);
    expect(text).toHaveLength(4 + 256 * 1024);
  });

  it("refuses a file that is there already", async () => {
    const path = join(folder, "out.txt");
    const first = openWrittenFile(path);
    await first.end();
    const second = openWrittenFile(path);
    // A piece that fits the buffer is taken before the file opens: the
    // failure comes at the next step.
    const wrote = (async () => {
      await second.write("again");
      await second.end();
    })();
    await expect(wrote).rejects.toMatchObject({ code: "EEXIST" });
  });

  it("fails what writes it when its folder is gone, not the process", async () => {
    const file = openWrittenFile(join(folder, "gone", "out.txt"));
    const wrote = (async () => {
      await file.write("a,b\n");
      await file.write("x".repeat(256 * 1024));
      await file.end();
    })();
    await expect(wrote).rejects.toMatchObject({ code: "ENOENT" });
    await expect(file.write("again")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("fails the next write and the end once the disk refuses one", async () => {
    const file = openWrittenFile(join(folder, "out.txt"));
    await file.write("a,b\n");
    // As the system says it of a disk with no room left.
    file.stream.destroy(
      Object.assign(new Error("no space left on device"), { code: "ENOSPC" }),
    );
    // Said to the person as the instance's lack of room, not as a fault.
    await expect(file.write("c,d\n")).rejects.toMatchObject({
      code: "instance_storage_full",
    });
    await expect(file.end()).rejects.toMatchObject({
      code: "instance_storage_full",
    });
  });

  it("fails work it waits on as soon as the file fails", async () => {
    const file = openWrittenFile(join(folder, "out.txt"));
    const never = new Promise<never>(() => undefined);
    const waiting = file.within(never);
    file.stream.destroy(
      Object.assign(new Error("no space left on device"), { code: "ENOSPC" }),
    );
    await expect(waiting).rejects.toMatchObject({
      code: "instance_storage_full",
    });
  });
});
