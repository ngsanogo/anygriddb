# 0212 — Connectors live beside the product

- Status: Accepted (amends 0094)
- Date: 2026-12-18
- Amends: [0094](0094-oauth-for-applications.md)
- Relates to: 0178 (a token makes no webhook), 0207 (Standard Webhooks)

## Context

ADR 0094 made the instance an OAuth 2.1 authorization server, and left
the connectors of automation services "outside this tree", their home and
their publisher to be decided (ROADMAP 106). Kept apart, a connector is
tested apart from the API it calls, and breaks unseen when that API
changes.

Each service asks something different of a connector:

- **n8n** loads a package of plain JavaScript under an open licence. Its
  OAuth2 credential sends a PKCE challenge only for its `pkce` grant, and
  it loads a node or a credential only from a file named after its class.
- **Zapier**'s platform packages, which a Zapier integration must depend
  on to be validated or published, are proprietary: they are not
  distributed under an open licence.
- **Make** has no file to import: an application is a set of sections
  sent one by one through its API, and its OAuth2 connection writes the
  PKCE challenge by hand.

## Decision

- **A connector that needs nothing but open code lives in this
  repository**, under `integrations/<service>/`, under the MIT licence,
  with no dependency. It is neither in the image nor in the release
  archive: an operator installs it in the service. Publishing it to a
  registry is a decision of its own.
- **Its tests run with `pnpm check`**, on Node's own runner: the files
  the service loads, the requests each operation sends, and the
  signatures it refuses. Before it lands it is tried against the service
  itself, on a stack of made-up data.
- **What it asks of the instance is what any application asks**: an
  authorization code with PKCE (S256), the client's secret in one place,
  then the REST API (`/api/v1`) with the token.
- **A trigger is a webhook made in the base**, to the address the service
  shows. A token makes no webhook (ADR 0178), so the connector registers
  none: the person pastes the address in AnyGridDB, then the secret
  AnyGridDB shows in the service. The trigger refuses a delivery whose
  Standard Webhooks signature (ADR 0207) does not hold, or whose time is
  more than five minutes from its own clock.
- **n8n's package is the first** (`integrations/n8n`): a credential, a
  node that reads and writes records, a trigger.
- **A connector whose service requires code under another licence does
  not live here.** Zapier's would depend on proprietary packages.

## Consequences

- A change to the REST API or to webhooks is made beside the connectors
  that call them: whoever changes one finds the other in the same tree,
  and its tests run in the same pull request.
- An operator installs the n8n package by copying its folder into n8n's
  custom extensions; nothing in the instance changes.
- Make's application comes here once its sections are tried against Make.

## Rejected

- **A repository per connector:** its tests would run apart from the API
  they call, and a change to that API would not meet them.
- **Connectors in the image:** the services load them, not the instance.
- **An API that registers webhooks for a connector:** a token would make
  something that outlives it, which ADR 0178 refuses. Pasting the address
  once is the price.
