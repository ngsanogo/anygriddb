import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, sources } from "./source-files.test-helpers";

// A name too long for its place ends with "…", which says that there is
// more of it. The ellipsis is a block's: on an element that lays its content
// out as a flex row, the same class cuts the name in the middle of a letter.
// The row holds the name in an element of its own, and that one is cut.

const FOLDERS = ["apps/web/app", "apps/web/components", "packages/ui/src"];

/** The class lists of a source that cut a name without its ellipsis. */
function cutWithoutEllipsis(source: string): string[] {
  const lists = source.match(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g) ?? [];
  return lists.filter((list) => {
    const classes = list.slice(1, -1).split(/\s+/);
    return (
      classes.includes("truncate") &&
      classes.some((name) => /^(inline-)?(flex|grid)$/.test(name))
    );
  });
}

describe("cutWithoutEllipsis", () => {
  it("finds a row that cuts its own text", () => {
    expect(
      cutWithoutEllipsis('cn("flex min-w-0 items-center truncate")'),
    ).toHaveLength(1);
    expect(
      cutWithoutEllipsis("`opt-${tone} inline-flex truncate`"),
    ).toHaveLength(1);
  });

  it("lets through a name cut in a row, or beside others in one", () => {
    expect(cutWithoutEllipsis('"min-w-0 flex-1 truncate"')).toEqual([]);
    expect(cutWithoutEllipsis('"flex items-center gap-2"')).toEqual([]);
  });
});

describe("the names the app cuts", () => {
  it("end with an ellipsis", () => {
    const found = FOLDERS.flatMap((folder) => sources(join(ROOT, folder)))
      .map((path) => ({
        path: relative(ROOT, path),
        lists: cutWithoutEllipsis(readFileSync(path, "utf8")),
      }))
      .filter(({ lists }) => lists.length > 0);
    expect(found).toEqual([]);
  });
});
