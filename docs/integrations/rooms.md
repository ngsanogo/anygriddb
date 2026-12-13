# Rooms and alerts

These channels live under Administration, Connections, Notifications,
next to the webhook. Each one hears the events that were checked when
it was saved. The address is HTTPS. A private address is allowed only
when private networks are turned on, on that same page.

## Matrix

Set the homeserver, for example `https://matrix.example.com`, the room
id, and an access token. The token is a secret. AnyGridDB sends one
text message per event:

`PUT /_matrix/client/v3/rooms/{roomId}/send/m.room.message/{eventId}`

The body is `{ "msgtype": "m.text", "body": "…" }`. The event id is the
transaction id, so a repeat does not post a second message.

## Mattermost and Rocket.Chat

Paste the incoming webhook address. It is a secret: it carries the key.
AnyGridDB POSTs `{ "text": "…" }`.

## Zulip

AnyGridDB speaks to Zulip's Slack-compatible incoming webhook. In Zulip,
under the settings of your bots, add a bot of the type **Incoming
webhook**, and subscribe it to the channel it writes to. Then generate
its URL for the **Slack-compatible webhook**, with a channel and a topic:

`https://zulip.example.com/api/v1/external/slack_incoming?api_key=…&stream=ops&topic=AnyGridDB`

The address contains the bot's key, so the whole address is a secret.
AnyGridDB POSTs `{ "text": "…" }`.

## Alertmanager

Set the Alertmanager address, for example
`https://alerts.example.com`. AnyGridDB POSTs a one-element array to
`/api/v2/alerts`. `labels.alertname` is the event type, `labels.subject`
the identifier it is about, `startsAt` when it happened, and
`generatorURL` the page to open. A username and password are sent as HTTP
basic authentication when the API requires them.

Two failures last until something ends them, and stay up that long:

| Alert                    | Labels                 | Ends with                             |
| ------------------------ | ---------------------- | ------------------------------------- |
| `datasource.unreachable` | `alertname`, `subject` | `datasource.recovered` on that source |
| `backup.failed`          | `alertname`            | the next `backup.succeeded`           |

The event that ends one is the same alert with its end, so the server
sends its own "resolved" message. A channel that hears the failure hears
its end too, checked or not, and neither is held back by the
[pace of a channel](notifications.md#a-signed-webhook). An alert nothing
ended is dropped after seven days.

Any other event has no end: the server drops it after its own
`resolve_timeout`, five minutes unless you changed it.
