import { describe, expect, it } from "vitest";
import { NOTIFY_DEDUPE_MS, NOTIFY_RATE_WINDOW_MS, rateDecision } from "./rate";
import { httpsUrlSchema } from "./provider";
import {
  NOTIFY_PROVIDERS,
  notifyProvider,
  notifyProviderView,
  parseProviderConfig,
} from "./registry";

describe("notification rate", () => {
  const now = 1_700_000_000_000;

  it("sends the first event and counts it", () => {
    expect(
      rateDecision(
        { now, windowStartedAt: null, sent: 0, lastSameAt: null },
        0,
      ),
    ).toMatchObject({ action: "send", sent: 1, suppressed: 0 });
  });

  it("suppresses the same subject inside five minutes, and the 21st send", () => {
    expect(
      rateDecision(
        { now, windowStartedAt: now, sent: 1, lastSameAt: now - 60_000 },
        0,
      ).action,
    ).toBe("suppress");
    expect(
      rateDecision(
        { now, windowStartedAt: now, sent: 20, lastSameAt: null },
        3,
      ),
    ).toMatchObject({ action: "suppress", sent: 20, suppressed: 4 });
  });

  it("starts a new window at its end exactly, and sends a subject again at its delay", () => {
    expect(
      rateDecision(
        {
          now,
          windowStartedAt: now - NOTIFY_RATE_WINDOW_MS,
          sent: 20,
          lastSameAt: null,
        },
        2,
      ),
    ).toMatchObject({
      action: "send",
      windowStartedAt: now,
      sent: 1,
      suppressed: 0,
      reset: true,
    });
    expect(
      rateDecision(
        {
          now,
          windowStartedAt: now - 1,
          sent: 1,
          lastSameAt: now - NOTIFY_DEDUPE_MS,
        },
        0,
      ),
    ).toMatchObject({
      action: "send",
      windowStartedAt: now - 1,
      sent: 2,
      reset: false,
    });
  });

  it("starts a new hour", () => {
    const decision = rateDecision(
      {
        now,
        windowStartedAt: now - 61 * 60 * 1000,
        sent: 20,
        lastSameAt: now - 61 * 60 * 1000,
      },
      9,
    );
    expect(decision).toMatchObject({
      action: "send",
      sent: 1,
      suppressed: 0,
      reset: true,
    });
  });
});

describe("the tools", () => {
  it("finds a tool by its id, and none for an id it does not know", () => {
    expect(notifyProvider("ntfy")?.id).toBe("ntfy");
    expect(notifyProvider("gotify")?.id).toBe("gotify");
    expect(notifyProvider("nope")).toBeUndefined();
  });

  it("describes a tool to the screen without the schemas it checks with", () => {
    for (const provider of NOTIFY_PROVIDERS) {
      const view = notifyProviderView(provider);
      expect(Object.keys(view).sort()).toEqual([
        "docsUrl",
        "family",
        "fields",
        "id",
        "label",
        "singleton",
        "subscribes",
      ]);
      expect(view).toMatchObject({
        id: provider.id,
        family: provider.family,
        label: provider.label,
        docsUrl: provider.docsUrl,
        subscribes: provider.subscribes,
        singleton: provider.singleton,
        fields: provider.fields,
      });
    }
  });
});

describe("webhook configuration", () => {
  const secrets = { secret: "a-long-enough-secret" };

  it("accepts an https address and a signing secret", () => {
    expect(
      parseProviderConfig(
        "webhook",
        { url: "https://hooks.example.com/in" },
        secrets,
      ).config,
    ).toEqual({ url: "https://hooks.example.com/in" });
  });

  it("refuses a clear-text address, a short secret, and an unknown tool", () => {
    const code = (body: () => unknown) => {
      try {
        body();
      } catch (error) {
        return (error as { code?: string }).code;
      }
      return undefined;
    };
    expect(
      code(() =>
        parseProviderConfig(
          "webhook",
          { url: "http://hooks.example.com/in" },
          secrets,
        ),
      ),
    ).toBe("invalid_integration");
    expect(
      code(() =>
        parseProviderConfig(
          "webhook",
          { url: "https://hooks.example.com/in" },
          { secret: "short" },
        ),
      ),
    ).toBe("invalid_integration");
    expect(code(() => parseProviderConfig("nope", {}, {}))).toBe(
      "invalid_integration",
    );
  });
});

describe("where a tool is reached", () => {
  const takes = (value: string) => httpsUrlSchema.safeParse(value).success;

  it("is an HTTPS address with no credentials in it, up to 2,000 characters", () => {
    expect(takes("https://tools.example.org/hook")).toBe(true);
    expect(httpsUrlSchema.parse("  https://tools.example.org/hook  ")).toBe(
      "https://tools.example.org/hook",
    );
    expect(takes(`https://tools.example.org/${"p".repeat(1_974)}`)).toBe(true);
    expect(takes(`https://tools.example.org/${"p".repeat(1_975)}`)).toBe(false);
    for (const refused of [
      "http://tools.example.org/hook",
      "https://user:secret@tools.example.org/hook",
      "https://user@tools.example.org/hook",
      "https://:secret@tools.example.org/hook",
      "ftp://tools.example.org/hook",
      "tools.example.org/hook",
    ]) {
      expect(takes(refused), refused).toBe(false);
    }
  });

  // Each address a tool's form asks for, in its settings or its secrets.
  const addresses: Array<[string, "config" | "secrets", string]> = [
    ["webhook", "config", "url"],
    ["ntfy", "config", "server"],
    ["gotify", "config", "url"],
    ["apprise", "config", "url"],
    ["matrix", "config", "homeserver"],
    ["alertmanager", "config", "url"],
    ["otlp", "config", "endpoint"],
    ["mattermost", "secrets", "webhookUrl"],
    ["rocketchat", "secrets", "webhookUrl"],
    ["zulip", "secrets", "webhookUrl"],
    ["healthchecks", "secrets", "pingUrl"],
  ];

  it.each(addresses)(
    "%s takes its %s's %s over HTTPS only",
    (id, part, key) => {
      const provider = NOTIFY_PROVIDERS.find((each) => each.id === id);
      if (!provider) throw new Error(`no tool ${id}`);
      const issueOn = (value: string) =>
        (provider[part].safeParse({ [key]: value }).error?.issues ?? []).some(
          (issue) => issue.path[0] === key,
        );
      expect(issueOn("https://tools.example.org/hook")).toBe(false);
      expect(issueOn("http://tools.example.org/hook")).toBe(true);
      expect(issueOn("https://user:secret@tools.example.org/hook")).toBe(true);
    },
  );
});

describe("what a tool's secrets take", () => {
  const takes = (id: string, secrets: unknown) => {
    const provider = NOTIFY_PROVIDERS.find((each) => each.id === id);
    if (!provider) throw new Error(`no tool ${id}`);
    return provider.secrets.safeParse(secrets).success;
  };

  it("lets a webhook set up to 20 headers, none of transport or the signature", () => {
    const secret = "s".repeat(16);
    const headers = (count: number) =>
      Object.fromEntries(
        Array.from({ length: count }, (_, index) => [`X-Team-${index}`, "a"]),
      );
    expect(takes("webhook", { secret, headers: headers(20) })).toBe(true);
    expect(takes("webhook", { secret, headers: headers(21) })).toBe(false);
    for (const name of ["X-AnyGrid-Signature", "Host", "content-length"]) {
      expect(
        takes("webhook", { secret, headers: { "X-Team": "a", [name]: "b" } }),
        name,
      ).toBe(false);
    }
  });

  it("asks a heartbeat for at least one of its addresses", () => {
    const at = "https://beats.example.org/ping";
    expect(takes("heartbeat", {})).toBe(false);
    for (const key of ["startUrl", "successUrl", "failUrl"]) {
      expect(takes("heartbeat", { [key]: at }), key).toBe(true);
    }
  });

  it("takes an error tracker's address with its key and project, over HTTPS", () => {
    expect(takes("sentry", { dsn: "https://key@errors.example.org/42" })).toBe(
      true,
    );
    for (const dsn of [
      "http://key@errors.example.org/42",
      "https://errors.example.org/42",
      "https://key@errors.example.org/",
      "https://key:secret@errors.example.org/42",
      "errors.example.org/42",
    ]) {
      expect(takes("sentry", { dsn }), dsn).toBe(false);
    }
  });
});
