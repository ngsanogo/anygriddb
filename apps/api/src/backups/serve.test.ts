import { describe, expect, it } from "vitest";
import { BackupStopped } from "./make.js";
import {
  dumpCommand,
  errorSaid,
  fixedSettings,
  serveBackups,
} from "./serve.js";

const recipient =
  "age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p";

describe("the backup service's environment", () => {
  it("gives pg_dump the database and the role by its environment alone", () => {
    const { command, args, env } = dumpCommand(
      "postgres://anygriddb_app:secret@db:5433/my%20grid?sslmode=verify-full&sslrootcert=/certs/ca.crt",
      "its own",
    );
    expect(command).toBe("pg_dump");
    expect(args.join(" ")).not.toMatch(/secret|its own|db/);
    expect(env).toMatchObject({
      PGHOST: "db",
      PGPORT: "5433",
      PGDATABASE: "my grid",
      PGUSER: "anygriddb_backup",
      PGPASSWORD: "its own",
      PGSSLMODE: "verify-full",
      PGSSLROOTCERT: "/certs/ca.crt",
    });
    // Nothing else of the service's own environment goes with it.
    expect(env).not.toHaveProperty("DATABASE_URL");
    expect(dumpCommand("postgres://u@db/grid", "x").env?.PGPORT).toBe("5432");
  });

  it("fixes the key and the days only when the operator gave them", () => {
    expect(fixedSettings({})).toEqual({
      fixedRecipient: null,
      fixedKeepDays: null,
    });
    expect(
      fixedSettings({
        BACKUP_AGE_RECIPIENT: ` ${recipient} `,
        BACKUP_KEEP_DAYS: "14",
      }),
    ).toEqual({ fixedRecipient: recipient, fixedKeepDays: 14 });
    expect(
      fixedSettings({ BACKUP_AGE_RECIPIENT: "", BACKUP_KEEP_DAYS: "" }),
    ).toEqual({ fixedRecipient: null, fixedKeepDays: null });
  });

  it("refuses a key or a number of days it would not keep to", () => {
    expect(() =>
      fixedSettings({ BACKUP_AGE_RECIPIENT: recipient.slice(0, -1) }),
    ).toThrow("BACKUP_AGE_RECIPIENT");
    for (const days of ["0", "1000", "a week", "-1"]) {
      expect(() => fixedSettings({ BACKUP_KEEP_DAYS: days })).toThrow(
        "BACKUP_KEEP_DAYS",
      );
    }
  });

  it("says in its log what the system said of a failure", () => {
    const cause = new Error("EACCES: permission denied, mkdir '/backups/x'");
    expect(errorSaid(new BackupStopped("folder", { cause }))).toMatchObject({
      message: "folder",
      cause: cause.message,
    });
    expect(errorSaid(new Error("alone"))).not.toHaveProperty("cause");
  });

  it("does not start without its database or its stack's name", async () => {
    await expect(serveBackups({})).rejects.toThrow("DATABASE_URL");
    await expect(
      serveBackups({ DATABASE_URL: "postgres://u@db/grid" }),
    ).rejects.toThrow("BACKUP_STACK");
  });
});
