import { describe, expect, it } from "vitest";
import { sendAlertmanager, sendIncomingText, sendMatrix } from "./rooms";
import type { NotifyPayload } from "./webhook";

const event = {
  id: "00000000-0000-4000-8000-000000000001",
  type: "job.failed",
  at: "2026-11-15T18:00:00.000Z",
  subject: "job-1",
  fields: { kind: "export", code: "internal_error" },
};

describe("room channels", () => {
  it("puts a Matrix message in the room, once per event", async () => {
    let seen: { url?: string; method?: string; body?: string; auth?: string } =
      {};
    await sendMatrix({
      config: {
        homeserver: "https://matrix.example.com",
        roomId: "!room:example.com",
      },
      secrets: { accessToken: "a-long-enough-secret" },
      event,
      allowPrivate: false,
      send: (request) => {
        seen = {
          url: request.url,
          method: request.method,
          body: request.body,
          auth: request.headers?.authorization,
        };
        return Promise.resolve({ status: 200, body: "{}" });
      },
    });
    expect(seen.method).toBe("PUT");
    expect(seen.url).toBe(
      "https://matrix.example.com/_matrix/client/v3/rooms/!room%3Aexample.com/send/m.room.message/00000000-0000-4000-8000-000000000001",
    );
    expect(seen.auth).toBe("Bearer a-long-enough-secret");
    expect(JSON.parse(seen.body ?? "")).toMatchObject({ msgtype: "m.text" });
  });

  it("refuses a Matrix homeserver that is not HTTPS", async () => {
    await expect(
      sendMatrix({
        config: { homeserver: "http://matrix.example.com", roomId: "!room" },
        secrets: { accessToken: "a-long-enough-secret" },
        event,
        allowPrivate: false,
        send: () => Promise.resolve({ status: 200, body: "" }),
      }),
    ).rejects.toThrow();
  });

  it("posts the text an incoming webhook takes, with the page to open", async () => {
    let seen: { url?: string; type?: string; body?: string } = {};
    // Zulip's Slack-compatible address; its "generic" one never existed.
    const webhookUrl =
      "https://zulip.example.com/api/v1/external/slack_incoming?api_key=abcdef&stream=ops";
    await sendIncomingText({
      config: {},
      secrets: { webhookUrl },
      event: { ...event, page: "https://grid.example.org/admin/instance/logs" },
      allowPrivate: false,
      send: (request) => {
        seen = {
          url: request.url,
          type: request.headers?.["content-type"],
          body: request.body,
        };
        return Promise.resolve({ status: 200, body: "ok" });
      },
    });
    expect(seen.url).toBe(webhookUrl);
    expect(seen.type).toBe("application/json");
    expect(JSON.parse(seen.body ?? "")).toEqual({
      text: "A background job failed\n\nJob job-1 (export) failed: internal_error.\nhttps://grid.example.org/admin/instance/logs",
    });
  });

  describe("Alertmanager, which knows an alert by its labels", () => {
    async function alert(sent: Partial<NotifyPayload>) {
      let body = "";
      await sendAlertmanager({
        config: { url: "https://alerts.example.com/" },
        secrets: {},
        event: { ...event, ...sent },
        allowPrivate: false,
        send: (request) => {
          expect(request.url).toBe("https://alerts.example.com/api/v2/alerts");
          body = request.body ?? "";
          return Promise.resolve({ status: 200, body: "" });
        },
      });
      const alerts = JSON.parse(body) as {
        labels: Record<string, string>;
        startsAt: string;
        endsAt?: string;
        generatorURL?: string;
      }[];
      expect(alerts).toHaveLength(1);
      return alerts[0];
    }
    const later = "2026-11-15T19:00:00.000Z";

    it("ends the alert a source's silence raised when it answers again", async () => {
      const raised = await alert({
        type: "datasource.unreachable",
        subject: "source-1",
      });
      const ended = await alert({
        type: "datasource.recovered",
        subject: "source-1",
        at: later,
      });
      expect(raised?.labels).toEqual({
        alertname: "datasource.unreachable",
        subject: "source-1",
      });
      // Up until then: past the few minutes an alert with no end lasts.
      expect(raised?.endsAt).toBe("2026-11-22T18:00:00.000Z");
      expect(ended?.labels).toEqual(raised?.labels);
      expect(ended?.endsAt).toBe(later);
    });

    it("raises a failure told after its end as one that is over", async () => {
      const raised = await alert({
        type: "datasource.unreachable",
        subject: "source-1",
        endedAt: later,
      });
      expect(raised?.startsAt).toBe(event.at);
      expect(raised?.endsAt).toBe(later);
    });

    it("ends a failed backup's alert with the next good one, a run of its own", async () => {
      const raised = await alert({ type: "backup.failed", subject: "run-1" });
      const ended = await alert({
        type: "backup.succeeded",
        subject: "run-2",
        at: later,
      });
      expect(raised?.labels).toEqual({ alertname: "backup.failed" });
      expect(ended?.labels).toEqual(raised?.labels);
      expect(ended?.endsAt).toBe(later);
    });

    it("raises an event nothing ends, a job that finished among them, and leaves its end to the server", async () => {
      for (const type of ["job.failed", "job.succeeded", "user.created"]) {
        const raised = await alert({
          type,
          page: "https://grid.example.org/admin",
        });
        expect(raised?.labels).toEqual({ alertname: type, subject: "job-1" });
        expect(raised?.startsAt).toBe(event.at);
        expect(raised).not.toHaveProperty("endsAt");
        expect(raised?.generatorURL).toBe("https://grid.example.org/admin");
      }
    });
  });
});
