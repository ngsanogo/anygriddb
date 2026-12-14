# 0204 — An identity provider of one's own

- Status: Accepted
- Date: 2026-12-14
- Amends: [0053](0053-sso-prove-and-sso-only.md) (single sign-on proved at
  save)
- Relates to: 0030 (every connection verified), 0135 (the outbound service),
  0164 (an address is proved), 0194 (what a SAML response signs)

## Context

Single sign-on was set up here against providers that run on the public
web. Set up against one an organization runs itself, four things stopped it:

- Its certificate is often signed by the organization's own authority. A
  mail relay's may be given (`SMTP_CA_FILE`); a provider's could not, and
  the only way was to change the authorities of the whole container.
- A failed test said one sentence for every cause: an address mistyped, a
  certificate not verified, an issuer without its last slash.
- The redirect URL, which the provider asks for before it gives a client,
  was shown once the client was saved.
- A provider has a page of its own where people open their applications. A
  SAML provider's posts an answer nothing here asked for, which was refused
  as a sign-in that took too long.

## Decision

- **A provider's private authority is given beside it**, in Administration
  or in `OIDC_CA_FILE`. It is trusted with the system's authorities, for the
  calls to that provider alone. No setting turns verification off.
- **A test and a save say what failed**: nobody answers, the certificate is
  not verified, no OpenID discovery there, or another issuer named, with
  that name.
- **What the provider asks for is shown first**, saved or not.
- **A SAML answer nobody asked for is not read.** The browser is sent to
  ask for a sign-in from here, and the provider, where the person is
  already signed in, answers that one. It happens once a minute at most for
  a browser, so that a provider that never names the request does not send
  it round for ever.
- **SAML attributes are read by the names providers give them.** The
  address is read from the same places as before, then from the claims named
  by a URI; the name of a new account from the display name, or the given and
  family names. Neither changes the account of someone already bound.
- **A SAML certificate is taken as the metadata writes it**, without its
  PEM lines.

## Rejected

- **Accepting an unasked SAML answer.** Nothing ties it to the browser that
  posts it: someone could sign another person in to an account of their
  choosing, and the answer could be played again.
- **Reading the provider's metadata from its address.** It would spare a
  paste, and make what signs people in depend on a document read again later.
- **Reading the authority of a certificate from the server that shows it.**
  Trusting what an unverified connection offers verifies nothing.

## Consequences

- A provider already set up goes on as it is. Migration 0189 adds the column
  that keeps the authority, a public certificate.
- An answer of the API changes: `admin.oidc.get` and `admin.saml.get` always
  hold the addresses, which were null before a save.
