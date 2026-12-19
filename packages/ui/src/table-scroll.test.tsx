import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TableScroll } from "./table-scroll";

describe("TableScroll", () => {
  it("names the scrolling region and lets the keyboard reach it", () => {
    const html = renderToStaticMarkup(
      <TableScroll label="Accounts">
        <table />
      </TableScroll>,
    );
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Accounts"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain("overflow-x-auto");
    expect(html).toContain("min-w-0");
  });

  it("scrolls both ways when the table is taller than its place", () => {
    const html = renderToStaticMarkup(
      <TableScroll label="Runs" both>
        <table />
      </TableScroll>,
    );
    expect(html).toContain("overflow-auto");
    expect(html).not.toContain("overflow-x-auto");
  });
});
