import { describe, expect, it } from "vitest";
import { tabTitle } from "./page-tab";

describe("tabTitle", () => {
  it("names the page, then where it is, then the instance", () => {
    expect(tabTitle(["Sessions", "Administration"], "Trial Register")).toBe(
      "Sessions · Administration · Trial Register",
    );
  });

  it("is the instance's name alone where no page is named", () => {
    expect(tabTitle([], "AnyGridDB")).toBe("AnyGridDB");
    expect(tabTitle([undefined, "  "], "AnyGridDB")).toBe("AnyGridDB");
  });
});
