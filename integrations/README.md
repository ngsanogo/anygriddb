# Connectors

Definitions for n8n, Zapier, and Make. They call an AnyGridDB instance
through its REST API (`/api/v1`) and its OAuth 2.1 endpoints
(`/oauth/authorize`, `/oauth/token`, `/oauth/revoke`). They are not
installed with the instance, and they are not part of its image.

An administrator registers the OAuth client in Administration, under
Connections, Applications. Choose the connector, replace `{host}` in the
redirect hint with the connector address, and `{app}` with the identifier
that connector shows, then paste that address. The
page shows this instance's authorize, token, and revoke URLs. The client
id and the secret are shown once. Nothing is registered on n8n, Zapier,
or Make by installing AnyGridDB.

The grant is an authorization code with PKCE (S256). The client proves
itself with its secret in the `Authorization: Basic` header, or in the
body, and not both. Calls send `Authorization: Bearer` and the access
token.

Example instance: `https://grid.example.org`.

## n8n

`integrations/n8n` is a community node package. Point n8n at this folder
(`AnyGridDb.node.js`, `AnyGridDb.credentials.js`). AnyGridDB does not
install it. `n8n-workflow` is a peer that n8n itself provides.

The credential **AnyGridDB OAuth2 API** takes the instance origin
(`https://grid.example.org`), the authorize URL, the token URL, and the
client id and secret from Administration. The redirect n8n uses is
`https://{host}/rest/oauth2-credential/callback`, where `{host}` is the
n8n host. Register that exact address on the OAuth client. The credential
sends the secret in the header. Turn on PKCE (S256) if the OAuth2
credential offers it: the instance requires the challenge.

**AnyGridDB** lists records (`GET /api/v1/tables/{tableId}/records`) and
creates one (`POST` the same path, body
`{ "records": [{ "fields": {} }] }`).

**AnyGridDB Trigger** receives the webhook AnyGridDB already sends. In
the base, under Webhooks, put the URL n8n shows and the event for a row
created (`insert`). The node keeps deliveries whose `event` is `insert`.

## Zapier

`integrations/zapier/index.js` is a plain definition. A publisher wraps
it with the Zapier platform tooling, which this repository does not
install: copy `authentication`, `creates`, `searches`, and `triggers`
into the app that tooling generates, and turn on PKCE (S256). Publish
from there. AnyGridDB does not publish it.

The person types the instance origin. Register the redirect URI the
platform shows on the OAuth client. The token request sends the client
id and secret in the body, not also in a header.

Create record posts `{ "records": [{ "fields": {} }] }`. Find records
reads `GET /api/v1/tables/{tableId}/records` and uses the `records`
array. The trigger is a webhook: paste its URL into the base's Webhooks
for `insert`. There is no API that registers the webhook.

## Make

`integrations/make/app.json` is a custom-app blueprint. The base URL is
`https://{host}`, which you replace with the instance origin. OAuth2
uses `/oauth/authorize` and `/oauth/token` with PKCE (S256) and the
client secret in the header. The modules list records, create a record,
and offer a webhook URL for `insert`. Register that URL in the base's
Webhooks. Import the blueprint in Make yourself. AnyGridDB does not
register an application there.
