import { describe, expect, it } from "vitest";
import { firstPageInputSchema, mayRead } from "./first-page";

describe("mayRead", () => {
  it("is so once signed in, where no second factor is asked or one is there", () => {
    expect(mayRead({ mfaRequired: false, mfaEnrolled: false })).toBe(true);
    expect(mayRead({ mfaRequired: false, mfaEnrolled: true })).toBe(true);
    expect(mayRead({ mfaRequired: true, mfaEnrolled: true })).toBe(true);
  });

  it("is not while the policy asks for a factor the account has not, nor signed out", () => {
    expect(mayRead({ mfaRequired: true, mfaEnrolled: false })).toBe(false);
    expect(mayRead(null)).toBe(false);
    expect(mayRead(undefined)).toBe(false);
  });
});

describe("what a first page says of its address", () => {
  it("names a table, or nothing", () => {
    const tableId = "0b0f6c1e-6f0a-4a57-9d55-0c1f5f1b2a3c";
    expect(firstPageInputSchema.parse({ tableId })).toEqual({ tableId });
    expect(firstPageInputSchema.parse({})).toEqual({});
  });

  it("refuses what is no table's id, and anything else", () => {
    expect(firstPageInputSchema.safeParse({ tableId: "tasks" }).success).toBe(
      false,
    );
    expect(
      firstPageInputSchema.safeParse({ baseId: "everything" }).success,
    ).toBe(false);
  });
});
