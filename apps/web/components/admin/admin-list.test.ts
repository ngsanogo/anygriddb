import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { adminCell, AdminTableHead } from "./admin-list";

describe("admin tables", () => {
  it("gives every cell, a header's included, the same room", () => {
    expect(adminCell()).toBe("px-3 py-2");
    const date = adminCell("text-xs whitespace-nowrap");
    expect(date).toContain("px-3 py-2");
    expect(date).toContain("whitespace-nowrap");
  });

  it("adds what a column needs without a second room", () => {
    const amount = adminCell("text-right", false, "tabular-nums");
    expect(amount).toBe("px-3 py-2 text-right tabular-nums");
    expect(adminCell("text-xs")).not.toMatch(/px-2|py-1/);
  });

  it("heads a table as a sheet: its header's colour and strong rule", () => {
    const html = renderToStaticMarkup(
      createElement(AdminTableHead, {
        children: createElement("tr", null, createElement("th", null, "Name")),
      }),
    );
    expect(html).toContain("bg-head");
    expect(html).toContain("var(--color-strong-border)");
    expect(html).not.toContain("bg-muted");
  });
});
