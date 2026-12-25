import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, sources } from "./source-files.test-helpers";

// A class that names a colour the theme does not have draws nothing:
// Tailwind writes no rule for it and says nothing. The theme's colours are
// those of `packages/ui/src/styles.css`; the names below are the ones
// other design systems use for the same things, which a hand writes by
// habit (`text-destructive` stood on three failure screens, in the
// text's own colour, where `text-danger` was meant).

const FOLDERS = ["apps/web/app", "apps/web/components", "packages/ui/src"];
const THEME = new Set(
  [
    ...readFileSync(join(ROOT, "packages/ui/src/styles.css"), "utf8").matchAll(
      /--color-([a-z-]+):/g,
    ),
  ].map((match) => match[1] ?? ""),
);
const BORROWED = ["destructive", "secondary", "popover", "success", "info"];
const COLOURED =
  /(?:text|bg|border|outline|ring|fill|stroke|divide|decoration)-([a-z]+(?:-[a-z]+)*)/g;

/** The colours a source names that the theme does not have. */
function unknownColours(source: string): string[] {
  return [...source.matchAll(COLOURED)]
    .map((match) => match[1] ?? "")
    .filter(
      (name) =>
        !THEME.has(name) &&
        (name.endsWith("-foreground") ||
          BORROWED.some(
            (word) => name === word || name.startsWith(`${word}-`),
          )),
    );
}

describe("unknownColours", () => {
  it("finds a colour named as another design system names it", () => {
    expect(
      unknownColours('"h-6 w-6 text-destructive" "bg-card-foreground"'),
    ).toEqual(["destructive", "card-foreground"]);
  });

  it("lets through the theme's colours, and classes that name none", () => {
    expect(
      unknownColours(
        '"text-danger bg-danger text-danger-foreground text-muted-foreground border-strong-border text-xs text-left bg-transparent outline-ring"',
      ),
    ).toEqual([]);
  });
});

it("no class names a colour the theme does not have", () => {
  const found = FOLDERS.flatMap((folder) =>
    sources(join(ROOT, folder)).flatMap((file) =>
      unknownColours(readFileSync(file, "utf8")).map(
        (name) => `${relative(ROOT, file)}: ${name}`,
      ),
    ),
  );
  expect(found).toEqual([]);
});

// A row's tint is the name of an option's colour ("red"). Given to a style
// it is the browser's own red, the same under a dark theme and gone under a
// contrast one: the list drew it so, beside seven views that take the
// theme's through the class `row-tint-…`.
it("no style takes a row's tint as a colour", () => {
  const found = FOLDERS.flatMap((folder) =>
    sources(join(ROOT, folder))
      .filter((file) => /[cC]olor:\s*tint\b/.test(readFileSync(file, "utf8")))
      .map((file) => relative(ROOT, file)),
  );
  expect(found).toEqual([]);
});

// A `var(--name)` the theme does not define draws nothing either: the
// header of every administration list drew its rule with `--border`, a
// name no stylesheet sets, and showed none.
const DEFINED = new Set(
  [
    ...readFileSync(join(ROOT, "packages/ui/src/styles.css"), "utf8").matchAll(
      /(--[a-z0-9-]+):/g,
    ),
  ].map((match) => match[1] ?? ""),
);

/** The custom properties a source reads that no stylesheet of ours sets. */
function unknownVariables(source: string): string[] {
  return [...source.matchAll(/var\((--[a-zA-Z0-9-]+)/g)]
    .map((match) => match[1] ?? "")
    .filter((name) => !DEFINED.has(name));
}

describe("unknownVariables", () => {
  it("finds a variable no stylesheet sets", () => {
    expect(unknownVariables("shadow-[0_1px_0_0_var(--border)]")).toEqual([
      "--border",
    ]);
  });

  it("lets through the theme's variables", () => {
    expect(
      unknownVariables(
        "shadow-[0_1px_0_0_var(--color-border)] accent-[var(--tdb-primary)]",
      ),
    ).toEqual([]);
  });
});

it("no class reads a variable the theme does not set", () => {
  const found = FOLDERS.flatMap((folder) =>
    sources(join(ROOT, folder)).flatMap((file) =>
      unknownVariables(readFileSync(file, "utf8")).map(
        (name) => `${relative(ROOT, file)}: ${name}`,
      ),
    ),
  );
  expect(found).toEqual([]);
});
