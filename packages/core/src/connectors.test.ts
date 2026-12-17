import { describe, expect, it } from "vitest";
import {
  connectorPreset,
  connectorPresets,
  oauthEndpoints,
} from "./connectors";
import { isRedirectAddress } from "./oauth-redirect";

describe("connector presets", () => {
  it("names the three connectors and a hint an administrator completes", () => {
    expect(connectorPresets.map((preset) => preset.id)).toEqual([
      "n8n",
      "zapier",
      "make",
    ]);
    expect(oauthEndpoints).toEqual({
      authorize: "/oauth/authorize",
      token: "/oauth/token",
      revoke: "/oauth/revoke",
    });
    for (const preset of connectorPresets) {
      expect(connectorPreset(preset.id)).toEqual(preset);
      expect(preset.name.length).toBeGreaterThan(0);
      expect(preset.summary.length).toBeGreaterThan(0);
      const hint: string = preset.redirectHint;
      const templateOrAccepted =
        hint === "" || hint.includes("{host}") || isRedirectAddress(hint);
      expect(templateOrAccepted, hint).toBe(true);
      expect(hint.includes("{host}"), hint).toBe(true);
    }
  });

  it("refuses an id that is not a connector", () => {
    expect(connectorPreset("other")).toBeNull();
    expect(connectorPreset("")).toBeNull();
    expect(connectorPreset("n8n ")).toBeNull();
  });
});
