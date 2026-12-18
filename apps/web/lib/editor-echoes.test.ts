import { describe, expect, it } from "vitest";
import { editorEchoes } from "./editor-echoes";

describe("editorEchoes", () => {
  it("keeps what was typed when the page draws a text it was sent before", () => {
    const echoes = editorEchoes();
    echoes.sent("L");
    echoes.sent("LE");
    // The page draws "L" while the editor already holds "LE".
    expect(echoes.fromPage("L", "LE")).toBeUndefined();
    expect(echoes.fromPage("LE", "LE")).toBeUndefined();
  });

  it("writes a text the page set itself", () => {
    const echoes = editorEchoes();
    echoes.sent("a");
    expect(echoes.fromPage("a", "a")).toBeUndefined();
    expect(echoes.fromPage("return 1;", "a")).toBe("return 1;");
  });

  it("writes a text sent before once the page has caught up", () => {
    const echoes = editorEchoes();
    echoes.sent("a");
    echoes.sent("ab");
    expect(echoes.fromPage("ab", "ab")).toBeUndefined();
    // The page now sets "a" itself (a reset): it is no echo any more.
    expect(echoes.fromPage("a", "ab")).toBe("a");
  });

  it("forgets the texts before the one the page draws", () => {
    const echoes = editorEchoes();
    for (const text of ["a", "", "a", "ab", "abc"]) echoes.sent(text);
    expect(echoes.fromPage("ab", "abc")).toBeUndefined();
    // "a" and "" came before "ab": past, so set by the page now.
    expect(echoes.fromPage("", "abc")).toBe("");
  });

  it("writes a text set from outside when nothing was sent", () => {
    const echoes = editorEchoes();
    expect(echoes.fromPage("LEN(1)", "")).toBe("LEN(1)");
  });
});
