import { readFileSync } from "node:fs";
import { createElement, Suspense } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { drawing, page } from "./page-code";

function greeting(props: { name: string }) {
  return createElement("p", null, `Hello ${props.name}`);
}

describe("a page that loads its own code", () => {
  it("is drawn at once, with no wait, once its route loaded it", async () => {
    let loads = 0;
    const Hello = page(() => {
      loads += 1;
      return Promise.resolve(greeting);
    });
    await Hello.preload();
    await Hello.preload();
    expect(loads).toBe(1);
    // A render that cannot wait: what suspends would draw the fallback.
    expect(
      renderToStaticMarkup(
        createElement(
          Suspense,
          { fallback: "waiting" },
          createElement(Hello, { name: "Ada" }),
        ),
      ),
    ).toBe("<p>Hello Ada</p>");
  });

  it("waits as a lazy component does when drawn before its code", () => {
    const Hello = page(() => Promise.resolve(greeting));
    const drawn = renderToStaticMarkup(
      createElement(
        Suspense,
        { fallback: "waiting" },
        createElement(Hello, { name: "Ada" }),
      ),
    );
    expect(drawn).toContain("waiting");
    expect(drawn).not.toContain("Hello");
  });

  it("asks again for code that failed to load", async () => {
    let tries = 0;
    const Late = page(() => {
      tries += 1;
      return tries === 1
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(greeting);
    });
    await expect(Late.preload()).rejects.toThrow("offline");
    await Late.preload();
    expect(tries).toBe(2);
    expect(renderToStaticMarkup(createElement(Late, { name: "Ada" }))).toBe(
      "<p>Hello Ada</p>",
    );
  });

  it("loads, with a route's component, every page the component names", async () => {
    const loaded: string[] = [];
    const one = page(() => {
      loaded.push("one");
      return Promise.resolve(greeting);
    });
    const two = page(() => {
      loaded.push("two");
      return Promise.resolve(greeting);
    });
    const Route = drawing([one, two], function Route() {
      return null;
    });
    expect(loaded).toEqual([]);
    await Route.preload();
    expect(loaded).toEqual(["one", "two"]);
  });
});

/**
 * The pages a route's component draws without naming them (`drawing`):
 * the router would not load their code with the route, and each would
 * show its wait on its first visit. A page given as a route's component
 * is loaded by the router itself.
 */
function pagesNotNamed(source: string): string[] {
  const pages = [...source.matchAll(/^const (\w+) = page\(/gm)].flatMap(
    (found) => (found[1] ? [found[1]] : []),
  );
  const bodies = [
    ...source.matchAll(/drawing\(\s*\[([^\]]*)\],\s*function \w+\(\) \{/g),
  ].map((found) => {
    const from = found.index + found[0].length;
    let depth = 1;
    let to = from;
    while (depth > 0 && to < source.length) {
      if (source[to] === "{") depth += 1;
      if (source[to] === "}") depth -= 1;
      to += 1;
    }
    return {
      from,
      to,
      names: (found[1] ?? "").split(",").map((name) => name.trim()),
    };
  });
  return pages.flatMap((name) =>
    [...source.matchAll(new RegExp(`<${name}\\b`, "g"))]
      .filter(
        (use) =>
          !bodies.some(
            (body) =>
              use.index >= body.from &&
              use.index < body.to &&
              body.names.includes(name),
          ),
      )
      .map(
        (use) =>
          `${name}, line ${source.slice(0, use.index).split("\n").length}`,
      ),
  );
}

describe("pagesNotNamed", () => {
  const start =
    "const Grid = page(() => load());\nconst Card = page(() => load());\n";

  it("finds a page a route draws without naming it", () => {
    expect(
      pagesNotNamed(
        `${start}route({\n  component: function Table() {\n    return <Grid />;\n  },\n});`,
      ),
    ).toEqual(["Grid, line 5"]);
    expect(
      pagesNotNamed(
        `${start}route({\n  component: drawing([Card], function Table() {\n    return <Grid />;\n  }),\n});`,
      ),
    ).toEqual(["Grid, line 5"]);
  });

  it("leaves a page its route names, and one that is a route's component", () => {
    expect(
      pagesNotNamed(
        `${start}route({\n  component: drawing(\n    [Grid, Card],\n    function Table() {\n      return <Grid>{open ? <Card /> : null}</Grid>;\n    },\n  ),\n});\nroute({ component: Card });`,
      ),
    ).toEqual([]);
  });
});

describe("the router's pages", () => {
  const router = readFileSync(
    new URL("../app/router.tsx", import.meta.url),
    "utf8",
  );

  it("are each loaded with the route that draws them", () => {
    expect(router.match(/^const \w+ = page\(/gm)?.length).toBeGreaterThan(40);
    expect(pagesNotNamed(router)).toEqual([]);
  });
});
