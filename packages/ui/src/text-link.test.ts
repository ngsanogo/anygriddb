import { describe, expect, it } from "vitest";
import { textLink } from "./text-link";

describe("textLink", () => {
  it("underlines a link at rest, not only under the pointer", () => {
    expect(textLink()).toBe(
      "text-primary underline underline-offset-2 hover:decoration-2",
    );
    expect(textLink()).not.toContain("hover:underline");
  });

  it("lets a place set its size and room, not take the underline away", () => {
    const small = textLink("self-end text-xs");
    expect(small).toContain("self-end text-xs");
    expect(small).toMatch(/(^| )underline( |$)/);
  });
});
