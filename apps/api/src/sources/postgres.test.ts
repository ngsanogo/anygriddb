import { createServer, type AddressInfo, type Server } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { checkPostgres } from "./postgres.js";
import type { SourceConnection } from "./types.js";

/** What a pooler that lends a server for each transaction takes at the start. */
const TAKEN = new Set([
  "user",
  "database",
  "application_name",
  "client_encoding",
  "datestyle",
  "timezone",
  "standard_conforming_strings",
]);

function message(type: string, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts);
  const length = Buffer.alloc(4);
  length.writeInt32BE(body.length + 4);
  return Buffer.concat([Buffer.from(type), length, body]);
}
const int16 = (value: number) => {
  const bytes = Buffer.alloc(2);
  bytes.writeInt16BE(value);
  return bytes;
};
const int32 = (value: number) => {
  const bytes = Buffer.alloc(4);
  bytes.writeInt32BE(value);
  return bytes;
};
const text = (value: string) => Buffer.from(`${value}\0`);
const READY = message("Z", Buffer.from("I"));

/** One row, its columns' names, types and text. */
function row(columns: [name: string, type: number, value: string][]): Buffer {
  return Buffer.concat([
    message(
      "T",
      int16(columns.length),
      ...columns.map(([name, type]) =>
        Buffer.concat([
          text(name),
          int32(0),
          int16(0),
          int32(type),
          int16(-1),
          int32(-1),
          int16(0),
        ]),
      ),
    ),
    message(
      "D",
      int16(columns.length),
      ...columns.map(([, , value]) =>
        Buffer.concat([int32(Buffer.byteLength(value)), Buffer.from(value)]),
      ),
    ),
    message("C", text("SELECT 1")),
  ]);
}

let server: Server | undefined;
afterEach(() => {
  server?.close();
});

/** A pooler before a server: refuses a setting it does not track. */
async function pooler(superuser: boolean) {
  const statements: string[] = [];
  const listening = createServer((socket) => {
    let started = false;
    socket.on("error", () => undefined);
    socket.on("data", (data) => {
      if (typeof data === "string") return;
      if (!started) {
        started = true;
        const words = data.subarray(8).toString().split("\0");
        const unknown = words
          .filter((_, index) => index % 2 === 0 && words[index] !== "")
          .find((name) => !TAKEN.has(name.toLowerCase()));
        if (unknown) {
          socket.end(
            message(
              "E",
              text("SFATAL"),
              text("C08P01"),
              text(`Munsupported startup parameter: ${unknown}`),
              Buffer.from("\0"),
            ),
          );
          return;
        }
        socket.write(Buffer.concat([message("R", int32(0)), READY]));
        return;
      }
      if (data.toString("latin1", 0, 1) !== "Q") return;
      const statement = data.subarray(5, -1).toString();
      statements.push(statement);
      socket.write(
        Buffer.concat([
          statement.startsWith("select")
            ? row([
                ["version", 25, "17.5"],
                ["versionNumber", 23, "170005"],
                ["superuser", 16, superuser ? "t" : "f"],
              ])
            : message("C", text("SET")),
          READY,
        ]),
      );
    });
  });
  server = listening;
  await new Promise<void>((resolve) =>
    listening.listen(0, "127.0.0.1", resolve),
  );
  const source: SourceConnection = {
    engine: "postgres",
    host: "127.0.0.1",
    port: (listening.address() as AddressInfo).port,
    database: "erp",
    username: "anygriddb",
    password: "made-up",
    tlsCa: null,
    allowPlaintext: true,
    queryTimeoutMs: 15_000,
  };
  return { source, statements };
}

describe("a PostgreSQL source behind a pooler", () => {
  it("is reached, its time limit set inside the transaction", async () => {
    const { source, statements } = await pooler(false);
    await expect(
      checkPostgres(source, { allowPlaintext: true }),
    ).resolves.toEqual({ serverVersion: "17.5" });
    expect(statements[0]).toBe(
      "begin read only; set local statement_timeout = 15000",
    );
    expect(statements.at(-1)).toBe("commit");
  });

  it("still refuses a superuser", async () => {
    const { source, statements } = await pooler(true);
    await expect(
      checkPostgres(source, { allowPlaintext: true }),
    ).rejects.toMatchObject({ code: "source_admin_account" });
    expect(statements).not.toContain("commit");
  });
});
