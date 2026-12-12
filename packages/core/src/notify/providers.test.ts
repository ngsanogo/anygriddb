import { describe, expect, it } from "vitest";
import { NOTIFY_PROVIDERS } from "./registry";

const at = "https://tools.example.org/hook";

/** A setting each tool takes, every field of its form filled. */
const EXAMPLES: Record<
  string,
  { config: Record<string, unknown>; secrets: Record<string, unknown> }
> = {
  webhook: {
    config: { url: at },
    secrets: { secret: "s".repeat(16), headers: { "X-Team": "a" } },
  },
  ntfy: {
    config: { server: at },
    secrets: { topic: "team_alerts-1", token: "t" },
  },
  gotify: { config: { url: at }, secrets: { token: "t" } },
  apprise: {
    config: { url: at },
    secrets: { urls: "mailto://ops.example.org", username: "u", password: "p" },
  },
  smtp: { config: { recipients: ["ops@example.org"] }, secrets: {} },
  healthchecks: { config: {}, secrets: { pingUrl: at } },
  "uptime-kuma": { config: {}, secrets: { pushUrl: at } },
  heartbeat: {
    config: {},
    secrets: { startUrl: at, successUrl: at, failUrl: at },
  },
  matrix: {
    config: { homeserver: at, roomId: "!room:example.org" },
    secrets: { accessToken: "t" },
  },
  mattermost: { config: {}, secrets: { webhookUrl: at } },
  rocketchat: { config: {}, secrets: { webhookUrl: at } },
  zulip: { config: {}, secrets: { webhookUrl: at } },
  alertmanager: {
    config: { url: at },
    secrets: { username: "u", password: "p" },
  },
  metrics: { config: {}, secrets: { token: "t".repeat(32) } },
  sentry: { config: {}, secrets: { dsn: "https://key@errors.example.org/42" } },
  otlp: { config: { endpoint: at }, secrets: { headers: "x-team=a" } },
};

function tool(id: string) {
  const provider = NOTIFY_PROVIDERS.find((each) => each.id === id);
  const example = EXAMPLES[id];
  if (!provider || !example) throw new Error(`no tool ${id}`);
  return { provider, example };
}

const without = (value: Record<string, unknown>, key: string) =>
  Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));

describe("every notification tool", () => {
  it.each([
    [
      "webhook",
      "channel",
      true,
      false,
      ["url:url!", "secret:secret!", "headers:headers"],
    ],
    [
      "ntfy",
      "channel",
      true,
      false,
      ["server:url!", "topic:secret!", "token:secret"],
    ],
    ["gotify", "channel", true, false, ["url:url!", "token:secret!"]],
    [
      "apprise",
      "channel",
      true,
      false,
      ["url:url!", "urls:secret!", "username:secret", "password:secret"],
    ],
    ["smtp", "channel", true, false, ["recipients:strings!"]],
    ["healthchecks", "heartbeat", false, false, ["pingUrl:secret!"]],
    ["uptime-kuma", "heartbeat", false, false, ["pushUrl:secret!"]],
    [
      "heartbeat",
      "heartbeat",
      false,
      false,
      ["startUrl:secret", "successUrl:secret", "failUrl:secret"],
    ],
    [
      "matrix",
      "channel",
      true,
      false,
      ["homeserver:url!", "roomId:text!", "accessToken:secret!"],
    ],
    ["mattermost", "channel", true, false, ["webhookUrl:secret!"]],
    ["rocketchat", "channel", true, false, ["webhookUrl:secret!"]],
    ["zulip", "channel", true, false, ["webhookUrl:secret!"]],
    [
      "alertmanager",
      "channel",
      true,
      false,
      ["url:url!", "username:secret", "password:secret"],
    ],
    ["metrics", "metrics", false, true, ["token:secret!"]],
    ["sentry", "errors", false, true, ["dsn:secret!"]],
    ["otlp", "traces", false, true, ["endpoint:url!", "headers:secret"]],
  ] as const)(
    "%s is a %s tool that subscribes: %s, one per instance: %s, its form %j",
    (id, family, subscribes, singleton, form) => {
      const { provider } = tool(id);
      expect(provider).toMatchObject({ family, subscribes, singleton });
      expect(
        provider.fields.map(
          (field) => `${field.key}:${field.kind}${field.required ? "!" : ""}`,
        ),
      ).toEqual(form);
      expect(provider.label.trim()).not.toBe("");
      expect(new URL(provider.docsUrl).protocol).toBe("https:");
    },
  );

  it("has an example here, each of the sixteen", () => {
    expect(NOTIFY_PROVIDERS.map((provider) => provider.id).sort()).toEqual(
      Object.keys(EXAMPLES).sort(),
    );
  });

  it.each(Object.keys(EXAMPLES))(
    "%s keeps each secret among its secrets, never sent back, and the rest in its settings",
    (id) => {
      const { provider, example } = tool(id);
      expect(provider.config.safeParse(example.config).success).toBe(true);
      expect(provider.secrets.safeParse(example.secrets).success).toBe(true);
      for (const field of provider.fields) {
        const side = field.secret ? example.secrets : example.config;
        expect(Object.keys(side), field.key).toContain(field.key);
      }
      expect(
        [
          ...Object.keys(example.config),
          ...Object.keys(example.secrets),
        ].sort(),
      ).toEqual(provider.fields.map((field) => field.key).sort());
    },
  );

  it.each(Object.keys(EXAMPLES))(
    "%s refuses what its form requires left out, an unknown key, and an address in clear text",
    (id) => {
      const { provider, example } = tool(id);
      for (const field of provider.fields) {
        const [schema, side] = field.secret
          ? [provider.secrets, example.secrets]
          : [provider.config, example.config];
        expect(
          schema.safeParse(without(side, field.key)).success,
          field.key,
        ).toBe(!field.required);
      }
      expect(
        provider.config.safeParse({ ...example.config, other: "x" }).success,
      ).toBe(false);
      expect(
        provider.secrets.safeParse({ ...example.secrets, other: "x" }).success,
      ).toBe(false);
      for (const [schema, side] of [
        [provider.config, example.config],
        [provider.secrets, example.secrets],
      ] as const) {
        for (const [key, value] of Object.entries(side)) {
          if (value !== at) continue;
          expect(
            schema.safeParse({ ...side, [key]: at.replace("https:", "http:") })
              .success,
            key,
          ).toBe(false);
        }
      }
    },
  );
});

describe("the bounds of each tool's settings", () => {
  const takes = (id: string, side: "config" | "secrets", value: object) => {
    const { provider, example } = tool(id);
    return provider[side].safeParse({ ...example[side], ...value }).success;
  };

  it("lets a webhook set none of the headers that carry its request or its signature", () => {
    for (const name of [
      "Connection",
      "Content-Length",
      "Content-Type",
      "Host",
      "TE",
      "Trailer",
      "Transfer-Encoding",
      "Upgrade",
      "X-AnyGrid-Signature",
    ]) {
      expect(
        takes("webhook", "secrets", { headers: { [name]: "a" } }),
        name,
      ).toBe(false);
    }
    expect(takes("webhook", "secrets", { headers: { "X-Te": "a" } })).toBe(
      true,
    );
  });

  it("refuses a header's value that no call could carry", () => {
    const takes500 = (value: string) =>
      takes("webhook", "secrets", { headers: { "X-Key": value } });
    expect(takes500("Bearer abc")).toBe(true);
    expect(takes500(`abc${String.fromCodePoint(0x200b)}`)).toBe(false);
    expect(takes500("a\r\nHost: other.example.org")).toBe(false);
  });

  it("names a webhook's header in 1 to 64 letters, digits and -, its value up to 500 characters", () => {
    const header = (name: string, value = "a") =>
      takes("webhook", "secrets", { headers: { [name]: value } });
    expect(header("A".repeat(64))).toBe(true);
    for (const name of [
      "",
      "A".repeat(65),
      "X Team",
      "X-Team:",
      ":X-Team",
      "X_Team",
    ]) {
      expect(header(name), name).toBe(false);
    }
    expect(header("X-Team", "v".repeat(500))).toBe(true);
    expect(header("X-Team", "v".repeat(501))).toBe(false);
    expect(takes("webhook", "secrets", { secret: "s".repeat(15) })).toBe(false);
    expect(takes("webhook", "secrets", { secret: "s".repeat(200) })).toBe(true);
    expect(takes("webhook", "secrets", { secret: "s".repeat(201) })).toBe(
      false,
    );
  });

  it("keeps an error tracker's address and the traces' headers without the spaces around them", () => {
    expect(
      tool("sentry").provider.secrets.parse({
        dsn: " https://key@errors.example.org/42 ",
      }),
    ).toEqual({ dsn: "https://key@errors.example.org/42" });
    expect(
      tool("otlp").provider.secrets.parse({ headers: " x-team=a " }),
    ).toEqual({ headers: "x-team=a" });
    expect(
      takes("sentry", "secrets", {
        dsn: `https://key@errors.example.org/${"4".repeat(469)}`,
      }),
    ).toBe(true);
    expect(
      takes("sentry", "secrets", {
        dsn: `https://key@errors.example.org/${"4".repeat(470)}`,
      }),
    ).toBe(false);
  });

  it("takes an ntfy topic of 1 to 64 letters, digits, - and _", () => {
    expect(takes("ntfy", "secrets", { topic: "a".repeat(64) })).toBe(true);
    for (const topic of ["", "a".repeat(65), "team alerts", "team/alerts"]) {
      expect(takes("ntfy", "secrets", { topic }), topic).toBe(false);
    }
  });

  it("takes tokens of 1 to 200 characters, a metrics token of 32 at least", () => {
    for (const [id, key] of [
      ["ntfy", "token"],
      ["gotify", "token"],
    ] as const) {
      expect(takes(id, "secrets", { [key]: "t".repeat(200) })).toBe(true);
      expect(takes(id, "secrets", { [key]: "t".repeat(201) })).toBe(false);
      expect(takes(id, "secrets", { [key]: "" })).toBe(false);
    }
    expect(takes("matrix", "secrets", { accessToken: "t".repeat(500) })).toBe(
      true,
    );
    expect(takes("matrix", "secrets", { accessToken: "t".repeat(501) })).toBe(
      false,
    );
    expect(takes("matrix", "secrets", { accessToken: "" })).toBe(false);
    expect(takes("metrics", "secrets", { token: "t".repeat(200) })).toBe(true);
    for (const token of ["t".repeat(31), "t".repeat(201)]) {
      expect(takes("metrics", "secrets", { token })).toBe(false);
    }
  });

  it("takes a name and a password of 1 to 200 characters, the name trimmed", () => {
    for (const id of ["apprise", "alertmanager"]) {
      for (const key of ["username", "password"]) {
        expect(takes(id, "secrets", { [key]: "u".repeat(200) })).toBe(true);
        expect(takes(id, "secrets", { [key]: "u".repeat(201) })).toBe(false);
        expect(takes(id, "secrets", { [key]: "" })).toBe(false);
      }
      expect(takes(id, "secrets", { username: "   " })).toBe(false);
      expect(
        tool(id).provider.secrets.parse({
          ...tool(id).example.secrets,
          username: " ops ",
        }),
      ).toMatchObject({ username: "ops" });
    }
  });

  it("takes Apprise's addresses up to 4,000 characters", () => {
    expect(takes("apprise", "secrets", { urls: "u".repeat(4_000) })).toBe(true);
    expect(takes("apprise", "secrets", { urls: "u".repeat(4_001) })).toBe(
      false,
    );
    expect(takes("apprise", "secrets", { urls: "   " })).toBe(false);
  });

  it("mails 1 to 10 addresses, each one", () => {
    const recipients = (count: number) =>
      Array.from({ length: count }, (_, n) => `ops${String(n)}@example.org`);
    expect(takes("smtp", "config", { recipients: recipients(10) })).toBe(true);
    expect(takes("smtp", "config", { recipients: recipients(11) })).toBe(false);
    expect(takes("smtp", "config", { recipients: [] })).toBe(false);
    expect(takes("smtp", "config", { recipients: ["ops"] })).toBe(false);
    // 254 characters at most, a whole address.
    const address = (last: number) =>
      `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(last)}.org`;
    expect(address(57)).toHaveLength(254);
    expect(takes("smtp", "config", { recipients: [address(57)] })).toBe(true);
    expect(takes("smtp", "config", { recipients: [address(58)] })).toBe(false);
  });

  it("names a Matrix room in 1 to 200 characters, trimmed", () => {
    expect(takes("matrix", "config", { roomId: "r".repeat(200) })).toBe(true);
    expect(takes("matrix", "config", { roomId: "r".repeat(201) })).toBe(false);
    expect(takes("matrix", "config", { roomId: "   " })).toBe(false);
  });

  it("asks each heartbeat for its own address, and sends traces' headers up to 2,000 characters", () => {
    expect(takes("healthchecks", "secrets", { pingUrl: undefined })).toBe(
      false,
    );
    expect(
      tool("healthchecks").provider.secrets.safeParse({ pushUrl: at }).success,
    ).toBe(false);
    expect(
      tool("uptime-kuma").provider.secrets.safeParse({ pingUrl: at }).success,
    ).toBe(false);
    expect(takes("otlp", "secrets", { headers: "h".repeat(2_000) })).toBe(true);
    expect(takes("otlp", "secrets", { headers: "h".repeat(2_001) })).toBe(
      false,
    );
  });
});
