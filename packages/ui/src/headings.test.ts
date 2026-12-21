import { describe, expect, it } from "vitest";
import {
  entityHeading,
  listHeading,
  partHeading,
  sectionHeading,
} from "./headings";

describe("headings", () => {
  it("gives each role its own step of the scale", () => {
    expect(sectionHeading()).toBe("text-base font-semibold");
    expect(partHeading()).toBe("text-sm font-semibold");
    expect(entityHeading()).toBe("text-title font-semibold break-words");
    expect(listHeading()).toContain("text-xs");
    expect(listHeading()).toContain("border-b border-strong-border");
  });

  it("lets a place add its room, not change the role's size", () => {
    const panel = entityHeading("pt-4 pb-3 leading-tight");
    expect(panel).toContain("pt-4 pb-3 leading-tight");
    expect(panel).toContain("text-title");
    expect(partHeading("mb-2")).toBe("text-sm font-semibold mb-2");
    expect(sectionHeading("text-sm")).not.toContain("text-base");
  });

  it("never cuts an entity's name", () => {
    expect(entityHeading()).not.toContain("truncate");
    expect(entityHeading()).toContain("break-words");
  });
});
