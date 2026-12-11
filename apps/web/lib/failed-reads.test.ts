import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { retryFailedReads } from "./failed-reads";

const clients: QueryClient[] = [];

function newClient() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  return client;
}

afterEach(() => {
  for (const client of clients.splice(0)) client.clear();
});

/** A read a screen shows, failing first when `failsFirst`. */
async function shown(client: QueryClient, key: string, failsFirst: boolean) {
  const answers = { count: 0 };
  const read = vi.fn(() => {
    answers.count += 1;
    return failsFirst && answers.count === 1
      ? Promise.reject(new Error("unreachable"))
      : Promise.resolve(key);
  });
  const observer = new QueryObserver(client, {
    queryKey: [key],
    queryFn: read,
  });
  const leave = observer.subscribe(() => undefined);
  await vi.waitFor(() => {
    expect(observer.getCurrentResult().status).not.toBe("pending");
  });
  return { read, observer, leave };
}

describe("retryFailedReads", () => {
  it("asks again every read on screen that failed, and only those", async () => {
    const client = newClient();
    const tokens = await shown(client, "tokens", true);
    const preferences = await shown(client, "preferences", true);
    const catalog = await shown(client, "catalog", false);
    expect(tokens.observer.getCurrentResult().status).toBe("error");
    expect(preferences.observer.getCurrentResult().status).toBe("error");

    await retryFailedReads(client);

    expect(tokens.read).toHaveBeenCalledTimes(2);
    expect(preferences.read).toHaveBeenCalledTimes(2);
    expect(tokens.observer.getCurrentResult().data).toBe("tokens");
    expect(preferences.observer.getCurrentResult().data).toBe("preferences");
    expect(catalog.read).toHaveBeenCalledTimes(1);
  });

  it("leaves a failed read no screen shows any more", async () => {
    const client = newClient();
    const left = await shown(client, "left", true);
    expect(left.observer.getCurrentResult().status).toBe("error");
    left.leave();

    await retryFailedReads(client);

    expect(left.read).toHaveBeenCalledTimes(1);
  });
});
