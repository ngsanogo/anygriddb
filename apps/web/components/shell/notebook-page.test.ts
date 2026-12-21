import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  EmptyState,
  NotebookPage,
  NotebookWait,
  notebookFrame,
  RuledSection,
} from "./notebook-page";

describe("notebook page", () => {
  it("renders a ruled section with its title", () => {
    const html = renderToStaticMarkup(
      createElement(RuledSection, {
        title: "Members",
        description: "Who can open this base.",
        children: createElement("p", null, "body"),
      }),
    );
    expect(html).toContain("Members");
    expect(html).toContain("Who can open this base.");
    expect(html).toContain("border-rule");
    expect(html).toContain("body");
  });

  it("renders an empty state with an optional action", () => {
    const html = renderToStaticMarkup(
      createElement(EmptyState, {
        title: "Nothing here yet.",
        description: "Create a base to start.",
        action: createElement("button", { type: "button" }, "New base"),
      }),
    );
    expect(html).toContain("Nothing here yet.");
    expect(html).toContain("New base");
  });

  it("renders a page title at notebook scale", () => {
    const html = renderToStaticMarkup(
      createElement(NotebookPage, {
        title: "Administration",
        description: "Instance",
        children: createElement("div", null, "tabs"),
      }),
    );
    expect(html).toContain("Administration");
    expect(html).toContain("text-display");
  });

  it("keeps a loading page in the same column as the page", () => {
    const html = renderToStaticMarkup(createElement(NotebookWait));
    expect(html).toContain('role="status"');
    expect(html).toContain(notebookFrame());
  });

  it("lets a long title break and its actions wrap, within the page", () => {
    const html = renderToStaticMarkup(
      createElement(NotebookPage, {
        title: "Aname-of-one-word-typed-by-someone-that-runs-on",
        action: createElement("div", null, "three buttons"),
        children: null,
      }),
    );
    expect(html).toMatch(/<h1 class="[^"]*break-words[^"]*">/);
    // An action box that never shrinks keeps three buttons on one line,
    // wider than a phone.
    expect(html).toContain(
      '<div class="max-w-full min-w-0"><div>three buttons',
    );
    expect(html).not.toContain("shrink-0");
  });

  it("holds a page of sections unseen until they read, when asked", () => {
    const page = (together: boolean) =>
      renderToStaticMarkup(
        createElement(
          QueryClientProvider,
          { client: new QueryClient() },
          createElement(NotebookPage, {
            title: "Settings",
            together,
            children: createElement("section", null, "Members"),
          }),
        ),
      );
    // Laid out at once, so that the sections' reads start; seen once they
    // came, with the shape of a page of sections over them meanwhile.
    expect(page(true)).toContain(
      '<div class="flex flex-col invisible"><section>Members</section>',
    );
    expect(page(true)).toContain('role="status"');
    expect(page(false)).toContain("<section>Members</section>");
    expect(page(false)).not.toContain("invisible");
    expect(page(false)).not.toContain('role="status"');
  });

  it("puts a page's title where a wide page has it", () => {
    // One column for both, so the title is not moved from one to the
    // other; a page keeps its lines to a reading measure inside it.
    const page = notebookFrame().split(" ");
    const wide = notebookFrame("wide").split(" ");
    expect(page).toContain("max-w-6xl");
    expect(wide).toContain("max-w-6xl");
    expect(page).toContain("*:max-w-208");
    expect(wide).not.toContain("*:max-w-208");
    expect(page.filter((name) => name !== "*:max-w-208")).toEqual(wide);
  });
});
