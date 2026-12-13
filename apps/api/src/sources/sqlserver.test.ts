import { AppError } from "@anygriddb/core";
import { describe, expect, it } from "vitest";
import { sqlServerSourceError } from "./sqlserver.js";

describe("sqlServerSourceError", () => {
  const raised = (code: string, message: string, cause?: unknown) =>
    Object.assign(new Error(message, { cause }), { code });

  it("tells a server nobody reached from one that answers too late", () => {
    expect(
      sqlServerSourceError(
        raised(
          "ETIMEOUT",
          "Failed to connect to db.example.org:1433 in 10000ms",
        ),
      ),
    ).toMatchObject({ code: "source_unreachable", detail: "ETIMEDOUT" });
    expect(
      sqlServerSourceError(
        raised("ETIMEOUT", "Timeout: Request failed to complete in 15000ms"),
      ).code,
    ).toBe("source_timeout");
  });

  it("says why no address of the host took the call", () => {
    const tried = new AggregateError([
      raised("ECONNREFUSED", "connect ECONNREFUSED 192.0.2.7:1433"),
    ]);
    const error = sqlServerSourceError(
      raised("ESOCKET", "Failed to connect to db.example.org:1433", tried),
    );
    expect(error).toMatchObject({
      code: "source_unreachable",
      detail: "ECONNREFUSED",
    });
    expect(error.message).not.toContain("192.0.2.7");
  });

  it("keeps an error already told", () => {
    const known = new AppError("source_admin_account");
    expect(sqlServerSourceError(known)).toBe(known);
  });
});
