import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { main } from "./cli-commands.js";

describe("tableurdb database prepare", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("ends on its sentence alone when the database gives no connection", async () => {
    // Port 9 takes no connection here: refused at once.
    vi.stubEnv("DATABASE_URL", "postgres://grid@127.0.0.1:9/grid");
    vi.stubEnv("DATABASE_PASSWORD", "");
    vi.stubEnv("DATABASE_PASSWORD_FILE", "");
    const said: string[] = [];
    vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
      said.push(String(chunk));
      return true;
    });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {
      return undefined;
    });
    expect(await main(["database", "prepare"])).toBe(1);
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(
      /^TableurDB got no connection to its database \(ECONNREFUSED\)\. /,
    );
    // Nothing was asked of a database that gave no connection.
    expect(logged).not.toHaveBeenCalled();
  });
});

describe("tableurdb settings check", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /** What the command answers and says, under these settings. */
  async function checked(settings: Record<string, string>) {
    // No database answers there: the command asks none.
    vi.stubEnv("DATABASE_URL", "postgres://grid@127.0.0.1:9/grid");
    vi.stubEnv("AUTH_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    vi.stubEnv("PUBLIC_URL", "https://grid.example.org");
    for (const [name, value] of Object.entries(settings)) {
      vi.stubEnv(name, value);
    }
    let said = "";
    for (const stream of [process.stdout, process.stderr]) {
      vi.spyOn(stream, "write").mockImplementation((chunk) => {
        said += String(chunk);
        return true;
      });
    }
    return { code: await main(["settings", "check"]), said };
  }

  it("says that this version takes what it read", async () => {
    expect(await checked({})).toEqual({
      code: 0,
      said: "This version takes these settings.\n",
    });
  });

  it.each([
    ["an address", { PUBLIC_URL: "http://grid.example.org" }, /^PUBLIC_URL /],
    [
      "an authority that is not there",
      { SMTP_HOST: "mail.example.org", SMTP_CA_FILE: "/own-ca/absent.pem" },
      /^SMTP_CA_FILE could not be read/,
    ],
    [
      "a certificate, which the start opens after the rest",
      { TLS_CERT_FILE: "/own-tls/absent.pem", TLS_KEY_FILE: "/own-tls/k.pem" },
      /^TLS_(CERT|KEY)_FILE could not be read \(ENOENT\)/,
    ],
  ])("names %s it refuses, on one line", async (_what, settings, refusal) => {
    const { code, said } = await checked(settings);
    expect(code).toBe(1);
    expect(said).toMatch(refusal);
    expect(said.trimEnd().split("\n")).toHaveLength(1);
  });
});

describe("tableurdb demo", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("asks for a password before it reaches a database", async () => {
    vi.stubEnv("DEMO_PASSWORD", "");
    vi.stubEnv("DEMO_PASSWORD_FILE", "");
    vi.stubEnv("DATABASE_URL", "");
    const said: string[] = [];
    vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
      said.push(String(chunk));
      return true;
    });
    expect(await main(["demo"])).toBe(2);
    expect(said.join("")).toContain(
      "DEMO_PASSWORD or DEMO_PASSWORD_FILE is required",
    );
  });
});
