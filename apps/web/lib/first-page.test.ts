import { describe, expect, it } from "vitest";
import { startFirstPage } from "./first-page";

const shell = { id: "/app" };

/** A first page whose every call is noted, in order. */
function firstPage(
  routes: Array<{ id: string }>,
  answers: { offline?: boolean } = {},
) {
  const asked: string[] = [];
  const sent: Array<() => void> = [];
  const answer = <T>(value: T): Promise<T> =>
    answers.offline
      ? Promise.reject(new Error("offline"))
      : Promise.resolve(value);
  startFirstPage<{ id: string }>({
    routes,
    sessionRoute: shell,
    code: (route) => {
      asked.push(`code ${route.id}`);
      return answer(undefined);
    },
    instance: () => {
      asked.push("instance");
      return answer(undefined);
    },
    session: () => {
      asked.push("session");
      return answer(null);
    },
    onceSent: (run) => sent.push(run),
  });
  return { asked, sent };
}

/** Past every answer already on its way. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

describe("what a first page starts beside its words", () => {
  it("asks who is there before the code, which waits for the reads to leave", () => {
    const page = firstPage([{ id: "__root__" }, shell, { id: "/app/b" }]);
    expect(page.asked).toEqual(["instance", "session"]);
    expect(page.sent).toHaveLength(1);
    for (const run of page.sent) run();
    expect(page.asked).toEqual([
      "instance",
      "session",
      "code __root__",
      "code /app",
      "code /app/b",
    ]);
  });

  it("asks nothing about a session for a public page", async () => {
    const page = firstPage([{ id: "__root__" }, { id: "/s/$token" }]);
    for (const run of page.sent) run();
    await settled();
    expect(page.asked).toEqual(["instance", "code __root__", "code /s/$token"]);
  });

  it("leaves what failed to the router and the page, which ask again", async () => {
    const refused: unknown[] = [];
    const note = (reason: unknown) => refused.push(reason);
    process.on("unhandledRejection", note);
    const page = firstPage([shell], { offline: true });
    for (const run of page.sent) run();
    // A refusal nobody took would be reported once the turn ends.
    await settled();
    process.off("unhandledRejection", note);
    expect(page.asked).toEqual(["instance", "session", "code /app"]);
    expect(refused).toEqual([]);
  });

  it("takes a route with no code of its own", () => {
    const sent: Array<() => void> = [];
    startFirstPage({
      routes: [shell],
      sessionRoute: shell,
      code: () => undefined,
      instance: () => Promise.resolve(),
      session: () => Promise.resolve(null),
      onceSent: (run) => sent.push(run),
    });
    expect(() => {
      for (const run of sent) run();
    }).not.toThrow();
  });
});
