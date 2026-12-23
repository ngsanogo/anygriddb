import { createMemoryHistory } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { endEditsOnBack } from "./edit-ends-on-back";

/** A history of two pages, the second open, its keyboard in a field. */
function writing() {
  const history = createMemoryHistory({ initialEntries: ["/table"] });
  history.push("/table?row=1");
  const said: string[] = [];
  const field = { blur: () => said.push("saved") };
  const page = { querySelector: vi.fn(() => field) };
  endEditsOnBack(history, page);
  // The router, which draws the page again without the field.
  history.subscribe(() => said.push("drawn"));
  return { history, said };
}

describe("endEditsOnBack", () => {
  it("saves what is written before the page before it is drawn", () => {
    const { history, said } = writing();
    history.back();
    expect(said).toEqual(["saved", "drawn"]);
    history.forward();
    expect(said).toEqual(["saved", "drawn", "saved", "drawn"]);
  });

  it("leaves the keyboard alone when the page changes its own address", () => {
    const { history, said } = writing();
    history.replace("/table?row=2");
    history.push("/table?row=3");
    expect(said).toEqual(["drawn", "drawn"]);
  });
});
