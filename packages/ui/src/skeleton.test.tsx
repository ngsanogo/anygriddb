import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Loading, SkeletonRows, SkeletonText } from "./skeleton";

describe("a wait for a page's content", () => {
  it("says it loads, and keeps the shape's room unseen in its first moments", () => {
    const markup = renderToStaticMarkup(
      <Loading label="Loading the accounts">
        <SkeletonRows rows={3} />
      </Loading>,
    );
    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-label="Loading the accounts"');
    expect(markup).toContain('aria-busy="true"');
    // The shape is laid out at once, so what is under it does not move
    // when the answer comes; it is seen after 150 ms, so a quick answer
    // never flashes it.
    expect(markup.match(/h-10/g)).toHaveLength(4);
    expect(markup).toContain('class="contents invisible"');
  });

  it("draws its shape at once when the wait already lasted", () => {
    const markup = renderToStaticMarkup(
      <Loading waited>
        <SkeletonText lines={2} />
      </Loading>,
    );
    expect(markup).toContain('aria-busy="true"');
    expect(markup.match(/animate-pulse/g)).toHaveLength(2);
    expect(markup).not.toContain("invisible");
  });

  it("draws the shape it is given, hidden from a screen reader", () => {
    const rows = renderToStaticMarkup(<SkeletonRows rows={3} columns={2} />);
    // A head and three rows, each of two cells.
    expect(rows.match(/h-10/g)).toHaveLength(4);
    expect(rows.match(/aria-hidden="true"/g)).toHaveLength(8);
    const text = renderToStaticMarkup(<SkeletonText lines={1} />);
    expect(text.match(/animate-pulse/g)).toHaveLength(1);
    expect(text).not.toContain("w-2/3");
  });
});
