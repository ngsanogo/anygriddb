import { describe, expect, it } from "vitest";
import { refusedReads } from "./jobs";
import { Unreached } from "./reach";

describe("refusedReads", () => {
  it("counts a read the server refused", () => {
    expect(refusedReads(0, { reason: { code: "access_denied" } })).toBe(1);
    expect(refusedReads(2, { reason: { code: "not_found" } })).toBe(3);
  });

  it("does not count a server that did not answer: the job goes on", () => {
    expect(refusedReads(0, new Unreached())).toBe(0);
    expect(refusedReads(2, new Unreached())).toBe(2);
  });
});
