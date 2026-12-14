import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, sources } from "./source-files.test-helpers";

// The notebook identity (docs/brand.md): sheets and panels are rounded-sm,
// controls rounded-md, chips rounded-full; only floating chrome casts a
// shadow, and that shadow is the themed shadow-sm|md|lg — never bare
// `shadow`, and never a card radius (rounded-xl / rounded-2xl).

const FOLDERS = ["apps/web/app", "apps/web/components", "packages/ui/src"];
const BARE_SHADOW = /(?:^|[\s"'`])shadow(?=[\s"'`]|$)/;
const LARGE_RADIUS = /rounded-(?:xl|2xl|3xl)\b/;

/** Class lines only: comments that name a shadow must not trip the guard. */
function classLines(source: string): string {
  return source
    .split("\n")
    .filter((line) => /className|buttonVariants|\bcn\(/.test(line))
    .join("\n");
}

function surfaceSlips(source: string): string[] {
  const slips: string[] = [];
  if (BARE_SHADOW.test(classLines(source))) slips.push("bare shadow");
  if (LARGE_RADIUS.test(source)) slips.push("rounded-xl+");
  return slips;
}

describe("surfaceSlips", () => {
  it("flags a bare shadow and a card radius on class lines", () => {
    expect(
      surfaceSlips(
        'className="rounded-md shadow"\nclassName="rounded-xl border"',
      ),
    ).toEqual(["bare shadow", "rounded-xl+"]);
  });

  it("lets through the notebook floating recipe, and ignores prose", () => {
    expect(
      surfaceSlips(
        'className="rounded-sm border border-border bg-card shadow-lg"\n// Its rule is an inset shadow of its row group',
      ),
    ).toEqual([]);
  });
});

it("no class uses a bare shadow or a card radius on notebook surfaces", () => {
  const found = FOLDERS.flatMap((folder) =>
    sources(join(ROOT, folder)).flatMap((file) =>
      surfaceSlips(readFileSync(file, "utf8")).map(
        (slip) => `${relative(ROOT, file)}: ${slip}`,
      ),
    ),
  );
  expect(found).toEqual([]);
});
