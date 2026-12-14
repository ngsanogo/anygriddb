import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// What a state draws must be seen in every theme, and neither the build nor
// an accessibility check says when it is not, so the sources are read here.
//
// A control shows where the keyboard is with an outline, written
// `focus-visible:outline-2 focus-visible:outline-ring` (or under React
// Aria's `data-[focus-visible]:`). Tailwind's `outline-none` turns the
// outline's style off for every state of the element: beside it, that
// outline is two pixels wide and drawn by nothing.
//
// A contrast theme of the system (Windows' forced colours) draws no shadow,
// puts one background everywhere, and draws a transparent border: a ring
// said nothing there, a menu did not show the entry it was on, and every tab
// was underlined.

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const FOLDERS = ["apps/web/app", "apps/web/components", "packages/ui/src"];

function sources(folder: string, found: string[] = []): string[] {
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) sources(path, found);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      found.push(path);
    }
  }
  return found;
}

/** The class lists of a source that hide the outline they ask for. */
function hiddenRings(source: string): string[] {
  const lists = source.match(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g) ?? [];
  return lists.filter((list) => {
    const classes = list.slice(1, -1).split(/\s+/);
    return (
      classes.includes("outline-none") &&
      classes.some((name) => /(^|:)outline-\d+$/.test(name))
    );
  });
}

/** Classes a contrast theme draws otherwise, and what says the same there. */
const UNSEEN: ReadonlyArray<[RegExp, string]> = [
  [
    /(?:focus[a-z-]*|data-\[focus[a-z-]*\]):ring-\S+/g,
    "outline-2 outline-ring",
  ],
  [/(?:data-\[(?:focused|selected)[^\]]*\]):bg-muted\b/g, "bg-marked"],
  [/\bborder-transparent\b/g, "border-unseen"],
];

function unseenInContrast(source: string): string[] {
  return UNSEEN.flatMap(([pattern, instead]) =>
    (source.match(pattern) ?? []).map((name) => `${name}: ${instead}`),
  );
}

describe("hiddenRings", () => {
  it("finds an outline that its own class list turns off", () => {
    expect(
      hiddenRings(
        'cn("rounded outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-ring")',
      ),
    ).toHaveLength(1);
  });

  it("lets through a ring left on, and none at all", () => {
    expect(
      hiddenRings(
        [
          '"rounded focus-visible:outline-2 focus-visible:outline-ring"',
          '"z-50 bg-card outline-none"',
        ].join("\n"),
      ),
    ).toEqual([]);
  });
});

describe("unseenInContrast", () => {
  it("finds a ring drawn as a shadow, a muted entry, a transparent border", () => {
    expect(
      unseenInContrast(
        '"focus-visible:ring-2 data-[focused]:bg-muted border-transparent"',
      ),
    ).toEqual([
      "focus-visible:ring-2: outline-2 outline-ring",
      "data-[focused]:bg-muted: bg-marked",
      "border-transparent: border-unseen",
    ]);
  });

  it("lets through what a contrast theme draws, and a ring that decorates", () => {
    expect(
      unseenInContrast(
        '"ring-2 ring-card hover:bg-muted data-[focused]:bg-marked border-unseen focus-visible:outline-2"',
      ),
    ).toEqual([]);
  });
});

it("every state is drawn where each theme shows it", () => {
  const found = FOLDERS.flatMap((folder) =>
    sources(join(ROOT, folder)).flatMap((file) => {
      const source = readFileSync(file, "utf8");
      return [...hiddenRings(source), ...unseenInContrast(source)].map(
        (what) => `${relative(ROOT, file)}: ${what.slice(0, 80)}`,
      );
    }),
  );
  expect(found).toEqual([]);
});
