import { AppError } from "@anygriddb/core";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Context } from "./context.js";
import { sharedLookup, t } from "./init.js";

/** A lookup that answers when the test says so. */
function gate() {
  let runs = 0;
  let open: (value: string) => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const run = () => {
    runs += 1;
    return new Promise<string>((resolve, reject) => {
      open = resolve;
      fail = reject;
    });
  };
  return {
    run,
    runs: () => runs,
    open: (value: string) => {
      open(value);
    },
    fail: (error: Error) => {
      fail(error);
    },
  };
}

describe("lookups shared by the procedures of one request", () => {
  it("asks once for the procedures that start together", async () => {
    const ctx = {} as Context;
    const lookup = gate();
    const answers = Promise.all([
      sharedLookup(ctx, "user", lookup.run),
      sharedLookup(ctx, "user", lookup.run),
      sharedLookup(ctx, "user", lookup.run),
    ]);
    lookup.open("alice");
    expect(await answers).toEqual(["alice", "alice", "alice"]);
    expect(lookup.runs()).toBe(1);
  });

  it("asks again once the lookup answered, and for another request or question", async () => {
    const ctx = {} as Context;
    const lookup = gate();
    const first = sharedLookup(ctx, "user", lookup.run);
    lookup.open("alice");
    await first;
    // The session may have ended meanwhile: nothing is kept.
    const second = sharedLookup(ctx, "user", lookup.run);
    lookup.open("nobody");
    expect(await second).toBe("nobody");
    expect(lookup.runs()).toBe(2);

    // Another request, and another question of the same one, ask for
    // themselves.
    const other = gate();
    const actor = gate();
    const mine = sharedLookup(ctx, "user", lookup.run);
    const theirs = sharedLookup({} as Context, "user", other.run);
    const who = sharedLookup(ctx, "actor", actor.run);
    expect([lookup.runs(), other.runs(), actor.runs()]).toEqual([3, 1, 1]);
    lookup.open("alice");
    other.open("bob");
    actor.open("carol");
    expect(await Promise.all([mine, theirs, who])).toEqual([
      "alice",
      "bob",
      "carol",
    ]);
  });

  it("gives a refusal to everyone who waited, and keeps none", async () => {
    const ctx = {} as Context;
    const lookup = gate();
    const both = Promise.allSettled([
      sharedLookup(ctx, "user", lookup.run),
      sharedLookup(ctx, "user", lookup.run),
    ]);
    lookup.fail(new Error("unauthorized"));
    expect((await both).map((result) => result.status)).toEqual([
      "rejected",
      "rejected",
    ]);
    const again = sharedLookup(ctx, "user", lookup.run);
    lookup.open("alice");
    expect(await again).toBe("alice");
    expect(lookup.runs()).toBe(2);
  });
});

describe("what a failed call tells its client", () => {
  const router = t.router({
    broken: t.procedure.query(() => {
      throw new Error('relation "salaries" does not exist');
    }),
    counted: t.procedure
      .input(z.object({ count: z.number() }))
      .query(({ input }) => input.count),
    refused: t.procedure.query(() => {
      throw new AppError("access_denied");
    }),
  });
  const failure = async (path: string, input?: unknown) => {
    const url = new URL(`https://grid.example.org/trpc/${path}`);
    if (input !== undefined) {
      url.searchParams.set("input", JSON.stringify(input));
    }
    const response = await fetchRequestHandler({
      endpoint: "/trpc",
      req: new Request(url),
      router,
      createContext: () => ({}) as Context,
    });
    const body = (await response.json()) as {
      error: {
        message: string;
        data: { reason: { code: string }; stack?: string };
      };
    };
    return [
      body.error.message,
      body.error.data.reason.code,
      body.error.data.stack,
    ];
  };

  it("keeps what failed and what a schema said in the server's log", async () => {
    expect([
      await failure("broken"),
      await failure("counted", { count: "many" }),
      await failure("refused"),
    ]).toEqual([
      ["Internal error", "internal_error", undefined],
      ["Invalid input", "invalid_input", undefined],
      [new AppError("access_denied").message, "access_denied", undefined],
    ]);
  });
});
