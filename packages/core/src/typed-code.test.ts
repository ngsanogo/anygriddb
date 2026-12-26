import { describe, expect, it } from "vitest";
import {
  backupCodeTypedSchema,
  holdsSixDigits,
  mayBeBackupCode,
  sixDigitsSchema,
  typedCode,
} from "./typed-code";

describe("a code as its person typed it", () => {
  it("takes the six digits with the spaces an app shows them with", () => {
    for (const typed of ["123456", "123 456", " 12 34 56 ", "123\u00a0456"]) {
      expect(sixDigitsSchema.parse(typed)).toBe("123456");
      expect(holdsSixDigits(typed)).toBe(true);
    }
  });

  it("refuses fewer digits, more, or anything else", () => {
    for (const typed of ["", "   ", "12345", "1234567", "12345a", "123-456"]) {
      expect(sixDigitsSchema.safeParse(typed).success).toBe(false);
      expect(holdsSixDigits(typed)).toBe(false);
    }
  });

  it("takes a backup code in groups, and refuses what cannot be one", () => {
    expect(backupCodeTypedSchema.parse(" ABCDE FGHJK ")).toBe("ABCDEFGHJK");
    expect(mayBeBackupCode("abcd-efgh")).toBe(true);
    for (const typed of ["", "ABC", "ABCDE!FGHJ", "A".repeat(33)]) {
      expect(mayBeBackupCode(typed)).toBe(false);
    }
  });

  it("leaves a code with no space as it is", () => {
    expect(typedCode("AbC-1")).toBe("AbC-1");
  });
});
