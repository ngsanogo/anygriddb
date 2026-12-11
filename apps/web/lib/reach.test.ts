import { afterEach, describe, expect, it, vi } from "vitest";
import { hearRefusals, reach, RefusedBeforeCall, Unreached } from "./reach";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("reach", () => {
  it("tells a request that got no answer from the page's own faults", async () => {
    const lost = new TypeError("Failed to fetch");
    vi.stubGlobal("fetch", () => Promise.reject(lost));
    const failure = await reach("/api/import/preview").catch(
      (cause: unknown) => cause,
    );
    expect(failure).toBeInstanceOf(Unreached);
    expect((failure as Unreached).cause).toBe(lost);
  });

  it("answers what the server answered, and lets a request given up stay so", async () => {
    const refused = new Response("{}", { status: 500 });
    vi.stubGlobal("fetch", () => Promise.resolve(refused));
    expect(await reach("/api/import/preview")).toBe(refused);
    const given = new DOMException("The operation was aborted.", "AbortError");
    vi.stubGlobal("fetch", () => Promise.reject(given));
    await expect(reach("/api/import/preview")).rejects.toBe(given);
  });
});

describe("a refusal made before any procedure ran", () => {
  const answering = (body: string, status: number) => {
    const answer = new Response(body, {
      status,
      headers: { "content-type": "application/json" },
    });
    return { answer, send: hearRefusals(() => Promise.resolve(answer)) };
  };

  it("is thrown with the server's code and what it is about", async () => {
    const limited = answering(
      JSON.stringify({
        error: "Too many requests from this address",
        code: "rate_limited",
      }),
      429,
    );
    const refusal = await limited
      .send("/trpc/rows.read")
      .catch((cause: unknown) => cause);
    expect(refusal).toBeInstanceOf(RefusedBeforeCall);
    expect(refusal).toMatchObject({ code: "rate_limited", detail: undefined });
    const large = answering(
      JSON.stringify({
        error: "File too large: 5 MB",
        code: "file_too_large",
        detail: "5 MB",
      }),
      413,
    );
    await expect(large.send("/trpc/rows.insertMany")).rejects.toMatchObject({
      code: "file_too_large",
      detail: "5 MB",
    });
  });

  it("is still a refusal under a code this page does not know", async () => {
    const newer = answering(
      JSON.stringify({ error: "Something newer", code: "made_up_later" }),
      409,
    );
    await expect(newer.send("/trpc/rows.read")).rejects.toMatchObject({
      name: "RefusedBeforeCall",
      code: "request_rejected",
    });
  });

  it("leaves every other answer to the procedures' client, still unread", async () => {
    // A result, and a procedure's own refusal, in the client's envelope.
    const result = answering(JSON.stringify({ result: { data: 1 } }), 200);
    expect(await result.send("/trpc/rows.read")).toBe(result.answer);
    const envelope = {
      error: {
        message: "Access denied",
        code: -32003,
        data: { reason: { code: "access_denied" } },
      },
    };
    for (const body of [envelope, [envelope]]) {
      const refused = answering(JSON.stringify(body), 403);
      const given = await refused.send("/trpc/rows.read");
      expect(given).toBe(refused.answer);
      expect(await given.json()).toEqual(body);
    }
    // A proxy's page in the API's place: no answer of the server's.
    const page = answering("<html>Bad gateway</html>", 502);
    const given = await page.send("/trpc/rows.read");
    expect(given).toBe(page.answer);
    expect(await given.text()).toBe("<html>Bad gateway</html>");
    // A body that names no code, or says its error as the envelope does.
    for (const body of [{ error: "x" }, { code: "rate_limited" }, null, "x"]) {
      const other = answering(JSON.stringify(body), 429);
      expect(await other.send("/trpc/rows.read")).toBe(other.answer);
    }
  });
});
