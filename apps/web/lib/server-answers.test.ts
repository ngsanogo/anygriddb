import { describe, expect, it, vi } from "vitest";
import { ServerAnswers, tellingAnswers } from "./server-answers";

describe("the server's answers", () => {
  it("are told, and a proxy's page or no answer is not one", async () => {
    const answers = new ServerAnswers();
    const heard = vi.fn();
    const leave = answers.listen(heard);
    const send = vi.fn<typeof fetch>();
    const fetching = tellingAnswers(send, answers);

    send.mockResolvedValueOnce(new Response("{}"));
    expect((await fetching("/trpc")).ok).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);

    send.mockResolvedValueOnce(new Response("Bad gateway", { status: 502 }));
    expect((await fetching("/trpc")).status).toBe(502);
    send.mockRejectedValueOnce(new TypeError("no network"));
    await expect(fetching("/trpc")).rejects.toThrow("no network");
    expect(heard).toHaveBeenCalledTimes(1);

    leave();
    send.mockResolvedValueOnce(new Response("{}"));
    await fetching("/trpc");
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
