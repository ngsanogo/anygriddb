import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { hiddenSides, TableScroll } from "./table-scroll";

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

  it("draws no shade before it knows its sizes", () => {
    const html = renderToStaticMarkup(
      <TableScroll label="Accounts" className="rounded-sm border">
        <table />
      </TableScroll>,
    );
    expect(html).not.toContain("data-hidden-side");
    // The frame keeps what the page gives it; the region inside scrolls.
    expect(html).toMatch(
      /^<div class="relative flex min-w-0 flex-col rounded-sm border">/,
    );
  });
});

describe("hiddenSides", () => {
  it("shades the side a wide table goes on to", () => {
    expect(
      hiddenSides({ scrollLeft: 0, scrollWidth: 900, clientWidth: 600 }),
    ).toEqual({ left: false, right: true });
    expect(
      hiddenSides({ scrollLeft: 150, scrollWidth: 900, clientWidth: 600 }),
    ).toEqual({ left: true, right: true });
    expect(
      hiddenSides({ scrollLeft: 300, scrollWidth: 900, clientWidth: 600 }),
    ).toEqual({ left: true, right: false });
  });

  it("shades nothing when the table fits, a pixel of rounding included", () => {
    expect(
      hiddenSides({ scrollLeft: 0, scrollWidth: 600, clientWidth: 600 }),
    ).toEqual({ left: false, right: false });
    expect(
      hiddenSides({ scrollLeft: 0, scrollWidth: 601, clientWidth: 600 }),
    ).toEqual({ left: false, right: false });
  });
});
